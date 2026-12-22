import fsp from 'fs/promises'
import path, { posix } from 'path'
import {
  getOutputFormat,
  getSpecialCondition,
  isTypesTarget,
  type OutputTarget,
  type ParsedExportsInfo,
} from './exports'
import { PackageMetadata, type Entries } from './types'
import { logger } from './logger'
import { baseNameWithoutExtension } from './util/file-path'
import {
  isESModulePackage,
  isTypescriptFile,
  sourceFilenameToExportFullPath,
} from './utils'
import {
  BINARY_TAG,
  DIST,
  SRC,
  dtsExtensionsMap,
  specialExportConventions,
} from './constants'
import {
  isPrivateSource,
  isTestSource,
  listSourceFiles,
} from './lib/source-files'
import {
  collectSpecifiers,
  resolveSpecifierToSourceFile,
} from './lib/module-specifiers'

/**
 * The source of every output package.json declares, and of the private modules
 * they share.
 *
 * An output of a condition, such as `react-server`, is built from the source
 * with that suffix if there is one, and from the one without it otherwise.
 */
export async function collectEntriesFromParsedExports(
  cwd: string,
  parsedExportsInfo: ParsedExportsInfo,
  pkg: PackageMetadata,
  /** The entry file given on the command line, instead of `src/index`. */
  cliSource: string | undefined,
): Promise<Entries> {
  const srcDir = path.join(cwd, SRC)
  const sources = await listSourceFiles(srcDir)
  const find = (exportPath: string) => {
    const file = sources.find(exportPath.replace(BINARY_TAG, 'bin'))
    return file && path.join(srcDir, file)
  }

  const entries: Entries = {}
  const add = (
    key: string,
    name: string,
    source: string,
    targets: OutputTarget[],
  ) => {
    entries[key] ??= { source, name, targets: [] }
    entries[key].source = source
    entries[key].targets.push(...targets)
  }

  for (const [exportPath, targets] of parsedExportsInfo) {
    for (const target of targets) {
      const condition = getSpecialCondition(target)
      const conditionPath = `${exportPath}.${condition}`
      const conditionSource =
        condition === 'default' ? undefined : find(conditionPath)
      if (conditionSource) {
        add(conditionPath, exportPath, conditionSource, [target])
        continue
      }
      const source = (exportPath === './index' && cliSource) || find(exportPath)
      if (source) add(exportPath, exportPath, source, [target])
    }
  }

  const formats = new Set(
    [...parsedExportsInfo.values()]
      .flat()
      .filter((target) => !isTypesTarget(target))
      .map((target) => getOutputFormat(pkg, target)),
  )
  const sourceFiles = sources.files.filter((file) => !isTestSource(file))
  const privateFiles = sourceFiles.filter(isPrivateSource)
  const reachable = await findReachablePrivateFiles(
    srcDir,
    privateFiles,
    sourceFiles,
  )
  if (process.env.DEBUG && reachable.size !== privateFiles.length) {
    const skipped = privateFiles.filter((file) => !reachable.has(file))
    logger.log(
      `Skipping ${skipped.length} private module(s) no export reaches: ${skipped.join(', ')}`,
    )
  }
  for (const file of privateFiles) {
    if (!reachable.has(file)) continue
    const exportPath = sourceFilenameToExportFullPath(file)
    add(
      exportPath,
      stripSpecialCondition(exportPath),
      path.join(srcDir, file),
      getPrivateTargets(file, pkg, formats),
    )
  }
  return entries
}

/** Where a private module is built to: `_utils.ts` -> `./dist/_utils.js`. */
function getPrivateTargets(
  file: string,
  pkg: PackageMetadata,
  packageFormats: Set<'cjs' | 'esm'>,
): OutputTarget[] {
  const isEsmPkg = isESModulePackage(pkg.type)
  const sourceExt = path.extname(file)
  const condition = getSpecialExportTypeFromSourcePath(file)
  const conditions = condition === 'default' ? [] : [condition]
  const output = `./${posix.join(DIST, file.slice(0, -sourceExt.length))}`

  return (['esm', 'cjs'] as const)
    .filter((format) => {
      if (sourceExt === '.cts') return format === 'cjs'
      if (sourceExt === '.mts') return format === 'esm'
      return packageFormats.size === 0 || packageFormats.has(format)
    })
    .flatMap((format) => {
      const formatCondition = format === 'esm' ? 'import' : 'require'
      const ext =
        (format === 'esm') === isEsmPkg
          ? 'js'
          : format === 'esm'
            ? 'mjs'
            : 'cjs'
      const js = {
        path: `${output}.${ext}`,
        conditions: [...conditions, formatCondition, 'default'],
      }
      if (!isTypescriptFile(file)) return [js]
      const types = {
        path: `${output}.${dtsExtensionsMap[ext]}`,
        conditions: [...conditions, formatCondition, 'types'],
      }
      return [types, js]
    })
}

export function getSpecialExportTypeFromComposedExportPath(
  composedExportType: string,
): string {
  const exportTypes = composedExportType.split('.')
  for (const exportType of exportTypes) {
    if (specialExportConventions.has(exportType)) {
      return exportType
    }
  }
  return 'default'
}

function getSpecialExportTypeFromSourcePath(sourcePath: string): string {
  const fileBaseName = baseNameWithoutExtension(sourcePath)
  return getSpecialExportTypeFromComposedExportPath(fileBaseName)
}

export function getSpecialExportTypeFromConditionNames(
  conditionNames: Set<string>,
): string {
  let exportType = 'default'
  conditionNames.forEach((value) => {
    if (specialExportConventions.has(value)) {
      exportType = value
    }
  })
  return exportType
}

// A trailing dot segment is only a condition if it actually names one.
// Anything else is part of the subpath, e.g. `./v1.2` or `./charts.min`.
const isConditionSuffix = (segment: string) =>
  specialExportConventions.has(segment) ||
  segment === 'import' ||
  segment === 'require' ||
  segment === 'types'

// ./index.react-server        -> ./index
// ./index.development.node    -> ./index
// ./v1.2/thing                -> ./v1.2/thing  (`2/thing` is not a condition)
function stripSpecialCondition(exportPath: string): string {
  let result = exportPath
  // Conditions can stack, e.g. `index.development.react-server.ts`.
  while (true) {
    const lastDot = result.lastIndexOf('.')
    // index 0 is the leading `.` of `./foo`, never a condition separator.
    if (lastDot <= 0) return result
    if (!isConditionSuffix(result.slice(lastDot + 1))) return result
    result = result.slice(0, lastDot)
  }
}

// ./index -> .
// ./index.development -> .
// ./index.react-server -> .
// ./shared -> ./shared
// ./shared.development -> ./shared
// $binary -> $binary
// $binary/index -> $binary
// $binary/foo -> $binary/foo
export function normalizeExportPath(exportPath: string): string {
  if (exportPath.startsWith(BINARY_TAG)) {
    if (exportPath === `${BINARY_TAG}/index`) {
      exportPath = BINARY_TAG
    }
    return exportPath
  }
  const baseName = stripSpecialCondition(exportPath)
  if (baseName === './index') {
    return '.'
  }
  return baseName
}

/**
 * The private modules something in `src` actually imports.
 *
 * A private module exists so that bundles built separately can share it through
 * one emitted file instead of each inlining a copy. One that nothing imports
 * shares nothing, and building it is not free: a codegen script sitting in `src`
 * next to the module it generates pulls whatever it imports — a devDependency
 * the size of the TypeScript compiler, in the case this was measured against —
 * into the package's module graph and into `dist`.
 *
 * Answered by asking which private modules are referenced rather than by walking
 * the graph from the entries, so no module has to be followed to reach another.
 * That keeps a private module imported only from unreachable code, which is the
 * safe direction and much less work: any specifier naming a private module has
 * to spell its underscore-prefixed segment, so a file not containing that text
 * cannot reference it and is never parsed.
 *
 * It only ever removes a module it has positively shown to be unreferenced.
 * Everything it cannot account for is kept: a specifier that resolves to nothing
 * on disk keeps every private module whose segment it spells, since it may be a
 * tsconfig path alias or the package's own name, and a file that will not parse
 * or that computes a specifier at runtime keeps all of them.
 *
 * Runtime-condition variants of one module (`_util.js` and
 * `_util.react-server.js`) are kept as a group: the variants are alternative
 * sources for a single export path, and the one an importer means depends on the
 * condition being built, not on which file the specifier spells.
 */
export async function findReachablePrivateFiles(
  sourceFolderPath: string,
  privateFiles: string[],
  /** Every source file in `src`, relative to it. */
  sourceFiles: string[],
): Promise<Set<string>> {
  // Nothing to decide, and most packages are here: no private modules means no
  // reason to read a single source file.
  if (privateFiles.length === 0) return new Set()

  /** absolute path -> the glob-relative name, and the export path it serves. */
  const privateByPath = new Map<string, { file: string; group: string }>()
  /**
   * Text a specifier naming one of these modules has to contain.
   *
   * Every segment, not just the underscore-prefixed one: a module inside a
   * private directory is named by its siblings relatively, so `_internal/events`
   * is reached by `'./events'`, which says nothing about `_internal`.
   */
  const privateTokens = new Set<string>()
  for (const file of privateFiles) {
    privateByPath.set(path.join(sourceFolderPath, file), {
      file,
      group: stripSpecialCondition(sourceFilenameToExportFullPath(file)),
    })
    for (const segment of file.split(/[/\\]/)) {
      privateTokens.add(baseNameWithoutExtension(segment))
      // `index.react-server` is also referred to as `index`.
      privateTokens.add(segment.split('.')[0])
    }
  }

  const referencedGroups = new Set<string>()

  for (const sourceFile of sourceFiles) {
    const importer = path.join(sourceFolderPath, sourceFile)
    let code: string
    try {
      code = await fsp.readFile(importer, 'utf8')
    } catch {
      continue
    }
    // A file mentioning none of the names cannot import one of these modules,
    // and one with no `import(`/`require(` cannot be hiding a computed
    // specifier — so there is nothing in it worth parsing.
    const mightReference = [...privateTokens].some((token) =>
      code.includes(token),
    )
    const mightCompute = code.includes('import(') || code.includes('require(')
    if (!mightReference && !mightCompute) continue

    const found = collectSpecifiers(code, importer)
    if (found == null || found.hasComputedSpecifier) {
      // A file that will not parse, or one importing a path it computes at
      // runtime, could reference anything. Stop deciding rather than decide
      // wrong.
      return new Set(privateFiles)
    }

    for (const specifier of found.specifiers) {
      const resolved = resolveSpecifierToSourceFile(importer, specifier)
      if (resolved) {
        const isPrivate = privateByPath.get(resolved)
        // A private module importing itself is not a reference to it.
        if (isPrivate && resolved !== importer) {
          referencedGroups.add(isPrivate.group)
        }
        continue
      }
      // Nothing on disk answers to this specifier, so it is either external or
      // routed through something not modelled here — a tsconfig path alias, or
      // the package's own name (`swr/_internal`). Both keep the file path, so
      // keep whatever it could have meant.
      const named = new Set(
        specifier
          .split('/')
          .filter((segment) => segment.startsWith('_'))
          .map(baseNameWithoutExtension),
      )
      if (named.size === 0) continue
      for (const { file, group } of privateByPath.values()) {
        const mentioned = file
          .split(/[/\\]/)
          .some((segment) => named.has(baseNameWithoutExtension(segment)))
        if (mentioned) referencedGroups.add(group)
      }
    }
  }

  const kept = new Set<string>()
  for (const { file, group } of privateByPath.values()) {
    if (referencedGroups.has(group)) kept.add(file)
  }
  return kept
}
