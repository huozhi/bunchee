import { basename, isAbsolute, relative, resolve, sep } from 'path'
import type { PreRenderedChunk } from 'rollup'
import type { OutputTarget } from '../../exports'
import { specialExportConventions } from '../../constants'
import { normalizePath } from '../../utils'
import type { OutputClaims } from './claims'
import { createPackagePaths, type PackagePaths } from './packages'

export function unbundleError(name: string, message: string): Error {
  return Object.assign(new Error(message), { name })
}

export function assertPublishable(file: string, dir: string): void {
  if (
    [normalizePath(dir), normalizePath(relative(dir, file))].some((part) =>
      part.split('/').includes('node_modules'),
    )
  ) {
    throw unbundleError(
      'BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT',
      `Unbundle output "${file}" contains a node_modules directory. Choose a publishable output path.`,
    )
  }
}

export const VENDOR_DIR = '_vendor/'

type Roots = {
  srcRoot: string
  /** Package root. */
  rootDir?: string
  packages: PackagePaths
}

function outsideRootError(id: string, srcRoot: string): Error {
  return unbundleError(
    'BUNCHEE_UNBUNDLE_OUTSIDE_ROOT',
    `Unbundle module "${id}" is outside source root "${srcRoot}", and not in a package with a name to publish it under. Move it into the source root, or add a "name" to the package.json it belongs to.`,
  )
}

function isInside(root: string, id: string): boolean {
  const rel = relative(root, id)
  return !(
    isAbsolute(rel) ||
    rel === '..' ||
    rel.startsWith(`..${sep}`) ||
    resolve(root, rel) !== resolve(id)
  )
}

/**
 * The publishable name of a real file: a path relative to the source root, or
 * for a file outside of it, `_vendor/<pkg>/...` when it belongs to another
 * package and `_root/...` when it belongs to this one, like `package.json`.
 * Files of no package are an error for real modules, and fall back to their
 * base name when they only name a virtual module.
 */
function logicalPath(
  id: string,
  { srcRoot, rootDir, packages }: Roots,
  strict: boolean,
): string {
  const installed = packages.installed(id)
  if (installed) return VENDOR_DIR + installed
  if (isInside(srcRoot, id)) return normalizePath(relative(srcRoot, id))
  const workspace = packages.workspace(id, rootDir)
  if (workspace) return VENDOR_DIR + workspace
  if (rootDir && isInside(rootDir, id)) {
    const path = normalizePath(relative(rootDir, id))
    return strict ? '_root/' + path : path
  }
  if (strict) throw outsideRootError(id, srcRoot)
  return basename(id)
}

/**
 * Virtual IDs often embed the absolute path of the module they wrap
 * (`\0/abs/dep.cjs?commonjs-es-import`, `\0native-addon:/abs/addon.node`).
 * Replace that path with its logical name so output file names stay the same
 * on every machine and never leak the build directory, then flatten the rest
 * into a portable file name.
 */
function virtualName(moduleId: string, roots: Roots): string {
  const raw = moduleId.slice(1)
  const match = /^(.*?)((?:(?<![A-Za-z])[A-Za-z]:)?[\\/][^?]*)(\?.*)?$/.exec(
    raw,
  )
  const logical = match
    ? match[1] + logicalPath(match[2], roots, false) + (match[3] ?? '')
    : raw
  return '_virtual/' + logical.replace(/[\x00-\x1f<>:"/\\|?*]/g, '_')
}

export function getUnbundleOutputPath({
  moduleId,
  dir,
  srcRoot,
  rootDir,
  packages = createPackagePaths(),
  ext,
  suffix,
}: Omit<Roots, 'packages'> & {
  moduleId: string
  dir: string
  /** Shared by every output of a build, so a package has one name in all. */
  packages?: PackagePaths
  ext: string
  suffix: string
}): string {
  const roots = { srcRoot, rootDir, packages }
  let name = moduleId.startsWith('\0')
    ? virtualName(moduleId, roots)
    : logicalPath(moduleId.split('?')[0], roots, true)
  name = name.replace(/(?:\.d\.[cm]?ts|\.[cm]?[jt]sx?)$/, '')
  const file = resolve(dir, name + suffix + ext)
  assertPublishable(file, dir)
  return file
}

export function createUnbundleFileNames({
  dir,
  srcRoot,
  outputFilesBySource,
  rootDir,
  packages,
  ext,
  suffix,
  claims,
}: {
  dir: string
  srcRoot: string
  rootDir?: string
  packages?: PackagePaths
  outputFilesBySource: Map<string, string>
  ext: string
  suffix: string
  claims: OutputClaims
}): (chunk: PreRenderedChunk) => string {
  return (chunk) => {
    const id = chunk.facadeModuleId
    if (!id)
      throw unbundleError(
        'BUNCHEE_UNBUNDLE_UNNAMED_CHUNK',
        `Cannot name unbundle chunk "${chunk.name}" without a source module.`,
      )
    const entryFile = chunk.isEntry ? outputFilesBySource.get(id) : undefined
    const file =
      entryFile ??
      getUnbundleOutputPath({
        moduleId: id,
        dir,
        srcRoot,
        rootDir,
        packages,
        ext,
        suffix,
      })
    claims.claim(file, id, dir)
    return normalizePath(relative(dir, file))
  }
}

export function getConditionSuffix(target: OutputTarget): string {
  const conditions = target.conditions.filter((name) =>
    specialExportConventions.has(name),
  )
  const filenameConditions = basename(target.path)
    .split('.')
    .filter((name) => conditions.includes(name))
  const ordered = [...new Set([...filenameConditions, ...conditions])]
  return ordered.length ? '.' + ordered.join('.') : ''
}
