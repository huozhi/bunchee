import { dirname, isAbsolute, join, resolve } from 'path'
import { promises as fsp, readFileSync, statSync } from 'fs'
import { Module } from 'module'
import pc from 'picocolors'
import { globSync } from 'tinyglobby'
import { fileExists } from './utils'
import { memoize } from './lib/memoize'
import { DEFAULT_TS_CONFIG } from './constants'
import { logger } from './logger'

/**
 * The compiler options bunchee itself reads, as written in tsconfig.json.
 * Declarations are emitted by the project's own `tsc` from the tsconfig file,
 * so nothing else is needed here, and the compiler is never loaded to read it.
 */
export type CompilerOptions = {
  target?: string
  jsx?: string
  esModuleInterop?: boolean
  declarationMap?: boolean
  /** Absolute, resolved against the tsconfig that set it. */
  baseUrl?: string
  paths?: Record<string, string[]>
  /** The directory of the tsconfig that set `paths`, which they resolve from without a `baseUrl`. */
  pathsBasePath?: string
  outDir?: string
  [option: string]: unknown
}

export type TypescriptOptions = {
  tsConfigPath: string | undefined
  tsCompilerOptions: CompilerOptions | undefined
  /**
   * The `.d.ts` files the tsconfig includes, such as global declarations.
   * Found on first call: only a build of declarations needs them.
   */
  declarationFiles?: () => string[]
}

type FileSpecs = {
  files?: string[]
  include?: string[]
  exclude?: string[]
  /** The directory of the tsconfig that set them. */
  base: string
}

type LoadedConfig = {
  compilerOptions: CompilerOptions
  files?: FileSpecs
  include?: FileSpecs
  exclude?: FileSpecs
}

/** Parses JSON with comments and trailing commas, as tsconfig.json allows. */
export function parseJsonc(text: string): any {
  let out = ''
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (c === '"') {
      let j = i + 1
      while (j < n && text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      out += text.slice(i, j + 1)
      i = j + 1
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end === -1 ? n : end + 2
    } else if (c === ',') {
      let j = i + 1
      while (j < n && /\s/.test(text[j])) j++
      // Comments between a trailing comma and the bracket are already gone
      // from `out` but not from `text`, so look past them too.
      let k = j
      while (text[k] === '/' && (text[k + 1] === '/' || text[k + 1] === '*')) {
        k =
          text[k + 1] === '/'
            ? text.indexOf('\n', k)
            : text.indexOf('*/', k) + 2
        if (k <= 0) k = n
        while (k < n && /\s/.test(text[k])) k++
      }
      if (text[k] !== '}' && text[k] !== ']') out += c
      i++
    } else {
      out += c
      i++
    }
  }
  return out.trim() ? JSON.parse(out) : {}
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Where an `extends` entry points, found the way TypeScript finds it. */
function resolveExtends(spec: string, from: string): string | undefined {
  if (spec.startsWith('.') || isAbsolute(spec)) {
    const path = resolve(from, spec)
    if (isFile(path)) return path
    if (!path.endsWith('.json') && isFile(path + '.json')) return path + '.json'
    return undefined
  }
  for (const nodeModules of (Module as any)._nodeModulePaths(
    from,
  ) as string[]) {
    const path = join(nodeModules, spec)
    if (isFile(path)) return path
    if (!path.endsWith('.json') && isFile(path + '.json')) return path + '.json'
    if (isDirectory(path)) {
      let entry = 'tsconfig.json'
      try {
        const pkg = JSON.parse(
          readFileSync(join(path, 'package.json'), 'utf-8'),
        )
        if (typeof pkg.tsconfig === 'string') entry = pkg.tsconfig
      } catch {}
      if (isFile(join(path, entry))) return join(path, entry)
    }
  }
  return undefined
}

function substituteConfigDir(value: unknown, configDir: string): any {
  if (typeof value === 'string') {
    return value.split('${configDir}').join(configDir)
  }
  if (Array.isArray(value)) {
    return value.map((item) => substituteConfigDir(item, configDir))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        substituteConfigDir(item, configDir),
      ]),
    )
  }
  return value
}

function loadConfig(
  path: string,
  configDir: string,
  seen: Set<string>,
): LoadedConfig {
  if (seen.has(path)) {
    throw new Error(`Circularity detected while resolving tsconfig: ${path}`)
  }
  seen.add(path)
  const raw = parseJsonc(readFileSync(path, 'utf-8'))
  const base = dirname(path)

  let result: LoadedConfig = { compilerOptions: {} }
  const parents =
    raw.extends === undefined
      ? []
      : Array.isArray(raw.extends)
        ? raw.extends
        : [raw.extends]
  for (const spec of parents) {
    const parentPath = resolveExtends(String(spec), base)
    if (!parentPath) {
      logger.warn(`Cannot find the tsconfig "${spec}" extended by ${path}`)
      continue
    }
    const parent = loadConfig(parentPath, configDir, new Set(seen))
    result = {
      compilerOptions: { ...result.compilerOptions, ...parent.compilerOptions },
      files: parent.files ?? result.files,
      include: parent.include ?? result.include,
      exclude: parent.exclude ?? result.exclude,
    }
  }

  // `${configDir}` always means the directory of the tsconfig being read,
  // whichever file in the chain writes it.
  const options: CompilerOptions = substituteConfigDir(
    raw.compilerOptions ?? {},
    configDir,
  )
  if (typeof options.baseUrl === 'string') {
    options.baseUrl = resolve(base, options.baseUrl)
  }
  if (typeof options.outDir === 'string') {
    options.outDir = resolve(base, options.outDir)
  }
  if (options.paths) options.pathsBasePath = base
  result.compilerOptions = { ...result.compilerOptions, ...options }
  for (const key of ['files', 'include', 'exclude'] as const) {
    if (Array.isArray(raw[key])) {
      result[key] = { [key]: substituteConfigDir(raw[key], configDir), base }
    }
  }
  return result
}

const DEFAULT_EXCLUDE = ['node_modules', 'bower_components', 'jspm_packages']

/** Glob patterns for a tsconfig `include` or `exclude` entry. */
function toGlobs(spec: string, base: string, isExclude: boolean): string[] {
  const pattern = resolve(base, spec).split('\\').join('/')
  const last = pattern.slice(pattern.lastIndexOf('/') + 1)
  // An entry naming a directory means everything in it.
  if (!/[*?]/.test(last) && !/\.[^.]+$/.test(last)) {
    return isExclude ? [pattern, pattern + '/**'] : [pattern + '/**/*']
  }
  return isExclude ? [pattern, pattern + '/**'] : [pattern]
}

function findDeclarationFiles(
  config: LoadedConfig,
  configDir: string,
  outDir: string | undefined,
): string[] {
  const isDeclaration = (file: string) => /\.d\.[cm]?ts$/.test(file)
  const result = new Set<string>()
  for (const file of config.files?.files ?? []) {
    const path = resolve(config.files!.base, file)
    if (isDeclaration(path)) result.add(path)
  }
  const include =
    config.include ??
    (config.files ? undefined : { include: ['**/*'], base: configDir })
  if (include?.include?.length) {
    const exclude = config.exclude
      ? config.exclude.exclude!.flatMap((spec) =>
          toGlobs(spec, config.exclude!.base, true),
        )
      : [
          ...DEFAULT_EXCLUDE.flatMap((dir) => toGlobs(dir, configDir, true)),
          ...(outDir ? toGlobs(outDir, configDir, true) : []),
        ]
    const files = globSync(
      include.include.flatMap((spec) => toGlobs(spec, include.base, false)),
      {
        absolute: true,
        ignore: [...exclude, '**/node_modules/**'],
        dot: false,
      },
    )
    for (const file of files) {
      if (isDeclaration(file)) result.add(resolve(file))
    }
  }
  return [...result]
}

export const resolveTsConfigPath = memoize(
  (
    cwd: string,
    tsconfigFileName: string | undefined = 'tsconfig.json',
  ): string | undefined => {
    let tsConfigPath: string | undefined
    tsConfigPath = resolve(cwd, tsconfigFileName)
    return fileExists(tsConfigPath) ? tsConfigPath : undefined
  },
)

function resolveTsConfigHandler(
  cwd: string,
  tsConfigPath: string | undefined,
): null | TypescriptOptions {
  if (!tsConfigPath) return null
  const configDir = dirname(tsConfigPath)
  const config = loadConfig(tsConfigPath, configDir, new Set())
  const tsCompilerOptions = config.compilerOptions
  let declarationFiles: string[] | undefined
  return {
    tsCompilerOptions,
    tsConfigPath,
    declarationFiles: () =>
      (declarationFiles ??= findDeclarationFiles(
        config,
        configDir,
        tsCompilerOptions.outDir,
      )),
  }
}

const resolveTsConfigCache = new Map<string, TypescriptOptions | null>()

export function resolveTsConfig(
  cwd: string,
  tsConfigPath: string | undefined,
): null | TypescriptOptions {
  const cacheKey = `${cwd}:${tsConfigPath || ''}`
  if (resolveTsConfigCache.has(cacheKey)) {
    return resolveTsConfigCache.get(cacheKey)!
  }
  const result = resolveTsConfigHandler(cwd, tsConfigPath)
  resolveTsConfigCache.set(cacheKey, result)
  return result
}

export async function writeDefaultTsconfig(tsConfigPath: string) {
  await fsp.writeFile(
    tsConfigPath,
    JSON.stringify(DEFAULT_TS_CONFIG, null, 2),
    'utf-8',
  )
  logger.log(
    `Detected using TypeScript but tsconfig.json is missing, created a ${pc.blue(
      'tsconfig.json',
    )} for you.`,
  )
}
