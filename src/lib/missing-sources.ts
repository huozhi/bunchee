import path, { posix } from 'path'
import { glob } from 'tinyglobby'
import {
  availableExtensions,
  BINARY_TAG,
  SRC,
  TESTS_GLOB_PATTERN,
} from '../constants'
import type { OutputTarget, ParsedExportsInfo } from '../exports'
import type { PackageMetadata } from '../types'
import { fileExists, isBinExportPath, normalizePath } from '../utils'
import { hasWildcardPattern } from '../wildcard'

/** What a build can write. Any other file of an export has to exist already. */
const BUILDABLE = /\.(?:[cm]?js|d\.[cm]?ts|css)$/

const EXTENSIONS = `{${[...availableExtensions].join(',')}}`

type MissingSource = {
  /** How package.json spells it: `"./utils"`, or `bin "cli"`. */
  label: string
  message: string
}

/** The first segment of a path in the package: `dist` for `./dist/a.js`. */
const topLevel = (file: string) => posix.normalize(file).split('/')[0]

/** `date-picker`, `DatePicker` and `date_picker` name the same thing. */
const comparable = (name: string) => name.toLowerCase().replace(/[-_]/g, '')

/** `src/cli.ts` → `cli`, `src/cli/index.ts` → `cli`, `src/index.ts` → `index`. */
function moduleName(file: string): string {
  const name = posix.basename(file).split('.')[0]
  const directory = posix.basename(posix.dirname(file))
  return name === 'index' && !['.', SRC, 'bin', 'lib'].includes(directory)
    ? directory
    : name
}

/**
 * Explains the exports that no source file was found for: where bunchee looks,
 * and which file looks like it was meant.
 */
export async function findMissingSources({
  cwd,
  pkg,
  missing,
  declared,
  builtSources,
  builtFiles,
}: {
  cwd: string
  pkg: PackageMetadata
  /** Exports without a source, with the files they should be built to. */
  missing: ParsedExportsInfo
  /** Every export path, after wildcards are expanded. */
  declared: string[]
  /** Absolute paths of the sources that were found, which are not meant. */
  builtSources: string[]
  /** The output files of those. */
  builtFiles: string[]
}): Promise<MissingSource[]> {
  const outputDirs = new Set(['dist', ...builtFiles.map(topLevel)])
  // Files that are published as they are, instead of being built.
  const isPublishedAsIs = (file: string) =>
    !outputDirs.has(topLevel(file)) && fileExists(path.resolve(cwd, file))

  const results: MissingSource[] = []
  let files: { modules: string[]; styles: string[] } | undefined

  for (const [exportPath, targets] of missing) {
    if (targets.every((target) => isPublishedAsIs(target.path))) continue
    const label = labelOf(exportPath)

    const [notBuildable] = targets.filter(({ path }) => !BUILDABLE.test(path))
    if (notBuildable) {
      results.push({ label, message: `${notBuildable.path} does not exist` })
      continue
    }

    files ??= await listSourceFiles(cwd)
    const isCss = targets.every((target) => target.path.endsWith('.css'))
    const used = new Set(
      builtSources.map((file) => normalizePath(path.relative(cwd, file))),
    )
    const candidates = findCandidates(
      exportPath,
      targets,
      (isCss ? files.styles : files.modules).filter((file) => !used.has(file)),
    )
    const base = expectedSource(exportPath)
    const extension = isCss
      ? '.css'
      : candidates.length
        ? posix.extname(candidates[0])
        : usesTypeScript(cwd, files.modules)
          ? '.ts'
          : '.js'
    const expected = base + extension
    results.push({
      label,
      message:
        candidates.length === 1
          ? `expected ${expected}, found ${candidates[0]}: move it there`
          : candidates.length
            ? `expected ${expected}, found ${candidates.slice(0, 3).join(' and ')}: move the right one there`
            : `expected ${expected}`,
    })
  }

  for (const pattern of unmatchedWildcards(pkg, declared, isPublishedAsIs)) {
    results.push({
      label: `"${pattern}"`,
      message: `no files match ${posix.join(SRC, pattern)}`,
    })
  }
  return results
}

function labelOf(exportPath: string): string {
  if (exportPath === BINARY_TAG) return 'bin'
  if (isBinExportPath(exportPath)) {
    return `bin "${exportPath.slice(BINARY_TAG.length + 1)}"`
  }
  return `"${exportPath === './index' ? '.' : exportPath}"`
}

/** Where the source of an export belongs, without its extension. */
function expectedSource(exportPath: string): string {
  if (exportPath === BINARY_TAG) return `${SRC}/bin/index`
  return posix.join(
    SRC,
    exportPath.replace(BINARY_TAG, 'bin').replace(/\.css$/, ''),
  )
}

/** The files with the name of the export, or else of the file it points to. */
function findCandidates(
  exportPath: string,
  targets: OutputTarget[],
  files: string[],
): string[] {
  const isBin = isBinExportPath(exportPath)
  const targetNames = targets.map(({ path }) => moduleName(path))
  const names = [
    // The export's own name, unless it is the package or its only command.
    ...(exportPath === BINARY_TAG ? [] : [moduleName(exportPath)]),
    ...targetNames,
    ...(isBin ? ['cli', 'bin'] : exportPath === './index' ? ['main'] : []),
  ]
  // Only a command can be in the directory of the commands.
  const pool = files.filter((file) => isBin || !file.startsWith(`${SRC}/bin/`))
  for (const name of names) {
    const found = pool.filter(
      (file) => comparable(moduleName(file)) === comparable(name),
    )
    if (found.length) return found
  }
  // `src/bin/index` is only the source of a `bin` without a name.
  return isBin ? pool.filter((file) => /^src\/bin\/index\.\w+$/.test(file)) : []
}

async function listSourceFiles(cwd: string) {
  const options = {
    cwd,
    ignore: [TESTS_GLOB_PATTERN, '**/node_modules/**', '**/*.d.*'],
    expandDirectories: false,
  }
  const [modules, styles, outside] = await Promise.all([
    glob(`${SRC}/**/*.${EXTENSIONS}`, options),
    glob(`${SRC}/**/*.css`, options),
    // Packages that do not have their sources in `src`.
    glob(`{,lib/,source/}{index,main,cli}.${EXTENSIONS}`, options),
  ])
  return { modules: [...modules, ...outside].sort(), styles: styles.sort() }
}

function usesTypeScript(cwd: string, modules: string[]): boolean {
  return (
    fileExists(path.join(cwd, 'tsconfig.json')) ||
    modules.some((file) => /\.[cm]?tsx?$/.test(file))
  )
}

/** Wildcard exports that expanded to nothing, and so are not built at all. */
function unmatchedWildcards(
  pkg: PackageMetadata,
  declared: string[],
  isPublishedAsIs: (file: string) => boolean,
): string[] {
  if (!pkg.exports || typeof pkg.exports === 'string') return []
  return Object.entries(pkg.exports)
    .filter(([pattern, value]) => {
      if (!pattern.startsWith('.') || !hasWildcardPattern(pattern)) return false
      const files = leaves(value)
      const isBuilt = files.some(
        (file) =>
          BUILDABLE.test(file) &&
          // `"./dist/*": "./dist/*"` gives access to files, it builds none.
          !file.startsWith(pattern) &&
          !isPublishedAsIs(posix.dirname(file.slice(0, file.indexOf('*') + 1))),
      )
      if (!isBuilt) return false
      const star = pattern.indexOf('*')
      const [before, after] = [pattern.slice(0, star), pattern.slice(star + 1)]
      return !declared.some(
        (exportPath) =>
          exportPath.startsWith(before) &&
          exportPath.endsWith(after) &&
          exportPath.length > before.length + after.length,
      )
    })
    .map(([pattern]) => pattern)
}

function leaves(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flatMap(leaves)
}

export function formatMissingSources(missing: MissingSource[]): string {
  const width = Math.max(...missing.map(({ label }) => label.length))
  return [
    'These exports in package.json are not built, as they have no source file:',
    ...missing.map(
      ({ label, message }) => `  ${label.padEnd(width)}  ${message}`,
    ),
    '',
  ].join('\n')
}
