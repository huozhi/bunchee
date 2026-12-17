import { existsSync, readFileSync, statSync } from 'fs'
import { dirname, isAbsolute, join, resolve } from 'path'

/**
 * Module resolution for declaration files, by the same rules TypeScript uses
 * for the specifiers a declaration file keeps: relative paths with TypeScript's
 * extension substitution, tsconfig `paths` and `baseUrl`, and for packages
 * whose types are bundled, the package's `types`.
 */

export type ResolveOptions = {
  /** `compilerOptions.paths`, with the directory its patterns resolve from. */
  paths?: Record<string, string[]>
  pathsBase?: string
  baseUrl?: string
}

const SOURCE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.d.ts',
  '.mts',
  '.d.mts',
  '.cts',
  '.d.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
]

/** The source written in TypeScript for a JavaScript specifier. */
const JS_TO_TS: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.d.ts', '.js', '.jsx'],
  '.jsx': ['.tsx', '.d.ts', '.jsx'],
  '.mjs': ['.mts', '.d.mts', '.mjs'],
  '.cjs': ['.cts', '.d.cts', '.cjs'],
}

function isFile(path: string) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** A file for an import path that names a module by its path. */
export function resolveModulePath(base: string): string | undefined {
  const ext = /\.[cm]?jsx?$/.exec(base)?.[0]
  if (ext) {
    const stem = base.slice(0, -ext.length)
    for (const candidate of JS_TO_TS[ext]) {
      if (isFile(stem + candidate)) return stem + candidate
    }
  }
  if (isFile(base) && SOURCE_EXTENSIONS.some((e) => base.endsWith(e)))
    return base
  for (const candidate of SOURCE_EXTENSIONS) {
    if (isFile(base + candidate)) return base + candidate
  }
  for (const candidate of SOURCE_EXTENSIONS) {
    const index = join(base, 'index' + candidate)
    if (isFile(index)) return index
  }
  return undefined
}

export function resolveDeclarationImport(
  source: string,
  importer: string,
  options: ResolveOptions,
): string | undefined {
  if (source.startsWith('.') || isAbsolute(source)) {
    return resolveModulePath(resolve(dirname(importer), source))
  }
  if (options.paths) {
    const base = options.pathsBase ?? options.baseUrl
    const match = matchPaths(source, options.paths)
    if (base && match) {
      for (const substitution of match) {
        const resolved = resolveModulePath(resolve(base, substitution))
        if (resolved) return resolved
      }
    }
  }
  if (options.baseUrl) {
    const resolved = resolveModulePath(resolve(options.baseUrl, source))
    if (resolved) return resolved
  }
  return undefined
}

/** The substitutions of the `paths` pattern that fits best, as TypeScript picks it. */
function matchPaths(
  source: string,
  paths: Record<string, string[]>,
): string[] | undefined {
  let best: { prefix: number; values: string[]; star: string } | undefined
  for (const [pattern, values] of Object.entries(paths)) {
    const star = pattern.indexOf('*')
    if (star === -1) {
      if (pattern === source) return values
      continue
    }
    const prefix = pattern.slice(0, star)
    const suffix = pattern.slice(star + 1)
    if (
      source.length >= prefix.length + suffix.length &&
      source.startsWith(prefix) &&
      source.endsWith(suffix) &&
      (!best || prefix.length > best.prefix)
    ) {
      best = {
        prefix: prefix.length,
        values,
        star: source.slice(prefix.length, source.length - suffix.length),
      }
    }
  }
  return best?.values.map((value) => value.replace('*', best!.star))
}

/**
 * The declaration file of a package import, for bundling a dependency's types
 * into the output (`dts.respectExternal`).
 */
export function resolvePackageTypes(
  source: string,
  importer: string,
): string | undefined {
  const parts = source.split('/')
  const nameLength = source.startsWith('@') ? 2 : 1
  const name = parts.slice(0, nameLength).join('/')
  const subpath = ['.', ...parts.slice(nameLength)].join('/')
  for (const packageName of [name, typesPackageName(name)]) {
    let dir = dirname(importer)
    while (true) {
      const packageDir = join(dir, 'node_modules', packageName)
      const packageJson = join(packageDir, 'package.json')
      if (existsSync(packageJson)) {
        const found = packageEntryTypes(packageDir, packageJson, subpath)
        if (found) return found
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return undefined
}

function typesPackageName(name: string) {
  return (
    '@types/' + (name.startsWith('@') ? name.slice(1).replace('/', '__') : name)
  )
}

function packageEntryTypes(
  packageDir: string,
  packageJson: string,
  subpath: string,
): string | undefined {
  let pkg: any
  try {
    pkg = JSON.parse(readFileSync(packageJson, 'utf-8'))
  } catch {
    return undefined
  }
  const toTypes = (target: string | undefined) => {
    if (!target) return undefined
    const file = resolve(packageDir, target)
    if (/\.d\.[cm]?ts$/.test(file)) return isFile(file) ? file : undefined
    return resolveModulePath(file)
  }
  if (pkg.exports) {
    const exports =
      typeof pkg.exports === 'string' ||
      Array.isArray(pkg.exports) ||
      !Object.keys(pkg.exports).some((key) => key.startsWith('.'))
        ? { '.': pkg.exports }
        : pkg.exports
    const found = toTypes(exportTarget(exports[subpath]))
    if (found) return found
  }
  if (subpath === '.') {
    return (
      toTypes(pkg.types ?? pkg.typings) ??
      resolveModulePath(join(packageDir, 'index'))
    )
  }
  return resolveModulePath(join(packageDir, subpath))
}

function exportTarget(value: any): string | undefined {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = exportTarget(item)
      if (found) return found
    }
    return undefined
  }
  if (value && typeof value === 'object') {
    for (const condition of ['types', 'import', 'default', 'require', 'node']) {
      if (condition in value) {
        const found = exportTarget(value[condition])
        if (found) return found
      }
    }
  }
  return undefined
}
