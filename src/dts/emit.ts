import { execFile, type ChildProcess } from 'child_process'
import {
  existsSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs'
import { Module, createRequire } from 'module'
import { tmpdir } from 'os'
import { dirname, isAbsolute, join, parse, relative, resolve } from 'path'
import { endProfile, startProfile } from '../lib/profile'

const require = createRequire(import.meta.url)

/**
 * Runs the project's own `tsc` once for all the declarations a package build
 * needs, into a directory of its own.
 *
 * Only the command line is used, never the compiler's JavaScript API: that is
 * what TypeScript 7 no longer has, and it is also the slowest way to emit —
 * the native compiler checks and writes a package in a fraction of the time.
 *
 * `rootDir` is the root of the file system, so every source's declaration sits
 * at the source's own absolute path under the output directory, and the
 * declaration for any source can be found without asking the compiler.
 */
export type DeclarationEmitter = {
  /** Emits, unless the declarations are already up to date. */
  ensure(): Promise<void>
  /** Marks the declarations stale, as after a file change in watch mode. */
  invalidate(): void
  /**
   * Adds a source the compilation did not reach and emits again. A module can
   * be part of the bundle without the compiler finding it from the roots: an
   * extensionless import under `moduleResolution: "nodenext"` does not resolve
   * for TypeScript, but does for the bundler.
   */
  include(source: string): Promise<void>
  /** Where the declaration of a source file is, if one was emitted. */
  declarationFile(source: string): string | undefined
  /**
   * The project's own files in the last compilation. A declaration can depend
   * on any of them through an inferred type, without importing it.
   */
  sourceFiles(): string[]
  /**
   * Whether the project's TypeScript reads import attributes written with
   * `with`, which TypeScript 5.3 introduced. Earlier versions fail to parse
   * a declaration file that has them, even with `skipLibCheck`.
   */
  readsImportAttributes: boolean
}

export function createDeclarationEmitter({
  cwd,
  tsConfigPath,
  files,
  compilerOptions,
}: {
  cwd: string
  tsConfigPath: string | undefined
  /** The program's root files. */
  files: string[]
  /** Compiler options in tsconfig.json form, over the project's own. */
  compilerOptions: Record<string, unknown>
}): DeclarationEmitter {
  const outDir = mkdtempSync(join(tmpdir(), 'bunchee-dts-'))
  let compiler: ChildProcess | undefined
  process.once('exit', () => {
    // When the build fails early the compiler is still writing to the directory.
    compiler?.kill('SIGKILL')
    try {
      rmSync(outDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 20,
      })
    } catch {
      // Left to the system's temp cleanup, rather than hiding the build's error.
    }
  })
  const root = parse(resolve(cwd)).root
  const configPath = join(outDir, 'tsconfig.json')
  const roots = new Set(files)
  // Rewritten before every run, as `include` can add root files.
  function writeConfig() {
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          ...(tsConfigPath && { extends: resolve(cwd, tsConfigPath) }),
          compilerOptions: {
            ...compilerOptions,
            declaration: true,
            emitDeclarationOnly: true,
            noEmit: false,
            // Kept for source maps of the declarations, and costs next to nothing.
            declarationMap: true,
            sourceMap: false,
            inlineSourceMap: false,
            outFile: null,
            outDir: join(outDir, 'out'),
            declarationDir: join(outDir, 'out'),
            rootDir: root,
            // Watch mode rebuilds re-check only what changed.
            composite: false,
            incremental: true,
            tsBuildInfoFile: join(outDir, 'tsconfig.tsbuildinfo'),
          },
          files: [...roots],
          include: [],
        },
        null,
        2,
      ),
    )
  }

  const { tsc, version } = resolveTsc(cwd)
  let current: Promise<void> | undefined
  let previous: Promise<void> = Promise.resolve()
  let sourceFiles: string[] = []
  let batch: Promise<void> | undefined

  function run(): Promise<void> {
    const started = startProfile()
    writeConfig()
    return new Promise<void>((resolvePromise, reject) => {
      compiler = execFile(
        process.execPath,
        [
          tsc,
          '-p',
          configPath,
          '--listFiles',
          '--pretty',
          String(!!process.stdout.isTTY),
        ],
        { cwd, maxBuffer: 64 * 1024 * 1024 },
        (error, stdout, stderr) => {
          const listed: string[] = []
          const messages: string[] = []
          for (const line of stdout.split(/\r?\n/)) {
            if (isAbsolute(line.trim()) && existsSync(line.trim()))
              listed.push(line.trim())
            else messages.push(line)
          }
          // Exit code 2 is "diagnostics present, outputs generated". Type
          // errors do not stop the declarations, as they never have: what
          // is emitted is what the build ships.
          if (!error || error.code === 2) {
            sourceFiles = listed.filter(
              (file) => !/[\\/]node_modules[\\/]/.test(file),
            )
            return resolvePromise()
          }
          const output = (messages.join('\n') + stderr).trim()
          reject(
            new Error(
              output
                ? `Failed to generate type declarations:\n${output}`
                : `Failed to run tsc: ${error.message}`,
            ),
          )
        },
      )
    }).finally(() => endProfile('dts.emit', started, { files: roots.size }))
  }

  return {
    ensure() {
      if (!current) {
        // A rebuild never overlaps a run still writing the same files.
        current = previous.catch(() => {}).then(run)
        previous = current
      }
      return current
    },
    invalidate() {
      current = undefined
    },
    sourceFiles: () => sourceFiles,
    readsImportAttributes: readsImportAttributes(version),
    include(source) {
      if (roots.has(source)) return current ?? Promise.resolve()
      roots.add(source)
      // The modules a graph is missing are found together, so they are added
      // in one run rather than one each.
      batch ??= new Promise((resolve) => setTimeout(resolve, 0)).then(() => {
        batch = undefined
        current = undefined
        return this.ensure()
      })
      return batch
    },
    declarationFile(source) {
      const file = declarationPath(outDir, root, source)
      if (existsSync(file)) return file
      // The compiler names files by their real path.
      try {
        const real = declarationPath(outDir, root, realpathSync(source))
        if (existsSync(real)) return real
      } catch {}
      return undefined
    },
  }
}

const DECLARATION_EXTENSIONS: Record<string, string> = {
  '.ts': '.d.ts',
  '.tsx': '.d.ts',
  '.js': '.d.ts',
  '.jsx': '.d.ts',
  '.mts': '.d.mts',
  '.mjs': '.d.mts',
  '.cts': '.d.cts',
  '.cjs': '.d.cts',
}

function declarationPath(outDir: string, root: string, source: string) {
  const { dir, name, ext } = parse(source)
  return join(
    outDir,
    'out',
    relative(root, dir),
    name + (DECLARATION_EXTENSIONS[ext] ?? '.d.ts'),
  )
}

function resolveTsc(cwd: string): { tsc: string; version: string } {
  const paths = [
    ...(Module as any)._nodeModulePaths(cwd),
    ...(Module as any)._nodeModulePaths(import.meta.dirname),
  ]
  let packageJson: string
  try {
    packageJson = require.resolve('typescript/package.json', { paths })
  } catch {
    throw new Error(
      'Could not find the TypeScript compiler. Try to install `typescript` as dev dependency',
    )
  }
  const { bin, version } = require(packageJson)
  return {
    tsc: resolve(dirname(packageJson), typeof bin === 'string' ? bin : bin.tsc),
    version,
  }
}

/** Whether a TypeScript version is 5.3 or later. */
export function readsImportAttributes(version: string): boolean {
  const [major, minor] = version.split('.').map(Number)
  return major > 5 || (major === 5 && minor >= 3)
}
