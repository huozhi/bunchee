import { randomBytes } from 'crypto'
import fs from 'fs'
import path from 'path'
import { expect } from 'vitest'
import {
  type ExcuteBuncheeResult,
  executeBunchee,
  type ExecuteOptions,
  reportOutputOnFailure,
} from './execute'

/**
 * A fixture to build, in a directory of its own:
 *
 * ```ts
 * const fx = fixture(__dirname)                       // a checked-in fixture
 * const fx = fixture({ 'src/index.ts': `export const a = 1` })   // inline
 *
 * const { code, stdout } = await fx.build({ args: ['--minify'] })
 * fx.read('dist/index.js')
 * fx.files()                // ['index.d.ts', 'index.js']
 * fx.write('package.json', { type: 'module' })   // before a build
 * ```
 *
 * A checked-in fixture is never built where it is: `fixture()` copies it to
 * `test/.tmp`, so a run cannot change, leave behind or delete anything in the
 * repository. The copy sits as deep in the
 * repository as the fixture (`test/integration/<name>` →
 * `test/.tmp/<name>-<id>`), so module resolution still finds the repository's
 * `node_modules` and `../..` paths land in the same place. Each `fixture()`
 * is a separate copy; builds of the same fixture share one, as rebuilds do.
 *
 * Copies are removed after each test file, and `test/.tmp` after the run (a
 * skipped file runs no hooks). Set TEST_NOT_CLEANUP to keep them.
 */
export type Fixture = {
  /** The fixture's directory: the copy, where it is built. Ready to use. */
  readonly dir: string
  /** `dir/dist`. */
  readonly distDir: string
  /** Runs bunchee with `--cwd` set to the fixture. */
  build(options?: BuildOptions): Promise<BuildResult>
  /** A file's text, by its path in the fixture. */
  read(file: string): string
  /** Writes a file; an object is written as JSON. */
  write(file: string, content: string | object): void
  exists(file: string): boolean
  /** The files under a directory of the fixture, `dist` by default, as sorted `/` paths. */
  files(dir?: string): string[]
}

export type BuildOptions = ExecuteOptions & {
  args?: string[]
  /** Stops the build after this many milliseconds, for watch mode. */
  abortTimeout?: number
}

export type BuildResult = ExcuteBuncheeResult

/** A directory to copy, or the files of an inline fixture by path. */
export type FixtureSource = string | Record<string, string | object>

export function fixture(source: FixtureSource): Fixture {
  const dir =
    typeof source === 'string' ? copyFixture(source) : writeInline(source)
  const at = (file: string) => path.join(dir, file)

  return {
    dir,
    distDir: path.join(dir, 'dist'),
    async build({ args = [], abortTimeout, ...options } = {}) {
      const result = await executeBunchee(['--cwd', dir, ...args], options, {
        abortTimeout,
      })
      reportOutputOnFailure(() => result)
      return result
    },
    read: (file) => fs.readFileSync(at(file), 'utf-8').replace(/\r\n/g, '\n'),
    write(file, content) {
      fs.mkdirSync(path.dirname(at(file)), { recursive: true })
      fs.writeFileSync(at(file), toText(content))
    },
    exists: (file) => fs.existsSync(at(file)),
    files: (sub = 'dist') => listFiles(at(sub)),
  }
}

const TEST_ROOT = path.resolve(__dirname, '..')
export const TMP_ROOT = path.join(TEST_ROOT, '.tmp')

/** Not copied: output of earlier in-place runs, snapshots, and the tests. */
const SKIPPED_DIRS = new Set(['dist', '.git', '__snapshot__', '__snapshots__'])
const isTestFile = (name: string) => /\.test\.[cm]?[jt]sx?$/.test(name)

/** Directories made for the test file running in this worker. */
const made = new Set<string>()

/** Removes what the test file made, unless TEST_NOT_CLEANUP is set. */
export function removeFixtureCopies() {
  for (const dir of made) {
    if (process.env.TEST_NOT_CLEANUP) console.log(`Kept fixture: ${dir}`)
    else fs.rmSync(dir, { recursive: true, force: true })
  }
  made.clear()
}

function reserve(name: string) {
  const id = randomBytes(4).toString('hex')
  return path.join(TMP_ROOT, `${name.replace(/[^\w.-]+/g, '-')}-${id}`)
}

function writeInline(files: Record<string, string | object>) {
  const dir = reserve(expect.getState().currentTestName ?? 'inline')
  made.add(dir)
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), toText(content))
  }
  return dir
}

/**
 * The copy of a directory under `test/`. A directory inside the running test
 * file's own (a package of a monorepo fixture) is a copy of the whole test
 * directory, so what it shares with its siblings comes along. A directory
 * outside `test/` is one the test made for itself, such as in the system's
 * temp directory, and is used where it is.
 */
function copyFixture(directory: string) {
  if (!directory.startsWith(TEST_ROOT + path.sep)) return directory
  if (directory.startsWith(TMP_ROOT + path.sep)) return directory
  const testPath = expect.getState().testPath
  const testDir = testPath && path.dirname(path.resolve(testPath))
  const root =
    testDir &&
    testDir !== TEST_ROOT &&
    (directory === testDir || directory.startsWith(testDir + path.sep))
      ? testDir
      : directory
  const target = reserve(path.basename(root))
  made.add(target)
  copyDirectory(root, target)
  return path.join(target, path.relative(root, directory))
}

/** A fixture's own `node_modules`, a dependency it ships, is linked. */
function copyDirectory(source: string, target: string) {
  fs.cpSync(source, target, {
    recursive: true,
    filter(src, dest) {
      if (src === source) return true
      const name = path.basename(src)
      if (name === 'node_modules') {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.symlinkSync(src, dest, 'junction')
        return false
      }
      return !SKIPPED_DIRS.has(name) && !isTestFile(name)
    },
  })
}

function toText(content: string | object) {
  return typeof content === 'string'
    ? content
    : JSON.stringify(content, null, 2) + '\n'
}

function listFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const file = path.join(dir, entry.name)
      return entry.isDirectory()
        ? listFiles(file, base)
        : [path.relative(base, file).split(path.sep).join('/')]
    })
    .sort()
}
