import { promises as fsp } from 'fs'
import { dirname, extname, join, resolve } from 'path'
import type { Plugin } from 'rollup'
import {
  minify,
  transform,
  type JsMinifyOptions,
  type Options,
} from '@swc/core'
import { createFilter, type FilterPattern } from '@rollup/pluginutils'
import type { CompilerOptions } from '../typescript'

/** Tried in this order for a relative import of a module. */
const EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mjs',
  '.js',
  '.cjs',
  '.jsx',
  '.mts',
  '.cts',
]
const SCRIPT_EXTENSION = /\.[cm]?[jt]sx?$/

export type SwcPluginOptions = {
  include: FilterPattern
  exclude: FilterPattern
  /** The project's compiler options, which the transform follows. */
  compilerOptions: CompilerOptions | undefined
  /** Options over those that follow from the compiler options. */
  swcOptions: Options
  /** Minifies each rendered chunk when set. */
  minify?: JsMinifyOptions
}

/**
 * The options that follow from tsconfig.json, as TypeScript would compile the
 * file: JSX, decorators and module paths.
 */
export function compilerOptionsToSwc(
  compilerOptions: CompilerOptions = {},
): Options {
  const jsx = compilerOptions.jsx?.toLowerCase()
  const legacyDecorators = Boolean(compilerOptions.experimentalDecorators)
  const baseUrl =
    compilerOptions.baseUrl ??
    (compilerOptions.paths ? compilerOptions.pathsBasePath : undefined)
  return {
    jsc: {
      externalHelpers: compilerOptions.importHelpers as boolean | undefined,
      target: toSwcTarget(compilerOptions.target),
      transform: {
        // `experimentalDecorators` are TypeScript's own decorators, which
        // differ from the standard ones in what a decorator receives.
        legacyDecorator: legacyDecorators,
        decoratorVersion: legacyDecorators ? '2021-12' : '2022-03',
        decoratorMetadata:
          legacyDecorators &&
          (compilerOptions.emitDecoratorMetadata as boolean | undefined),
        react: {
          runtime:
            jsx === 'react-jsx' || jsx === 'react-jsxdev'
              ? 'automatic'
              : 'classic',
          importSource: compilerOptions.jsxImportSource as string | undefined,
          pragma: compilerOptions.jsxFactory as string | undefined,
          pragmaFrag: compilerOptions.jsxFragmentFactory as string | undefined,
          development: jsx === 'react-jsxdev' || undefined,
        },
      },
      ...(baseUrl && {
        baseUrl,
        paths: compilerOptions.paths,
      }),
    },
  }
}

/** The newest yearly target swc accepts. It rejects later years outright. */
const NEWEST_SWC_TARGET = 2024

/**
 * The swc target for a TypeScript or command line target. A year after the
 * newest swc knows, such as TypeScript 7.1's `es2026`, becomes that newest
 * year: code for it runs on any later engine.
 */
export function toSwcTarget(target: string | undefined): any {
  if (!target) return undefined
  const lower = target.toLowerCase()
  const year = /^es(\d{4})$/.exec(lower)?.[1]
  return year && Number(year) > NEWEST_SWC_TARGET
    ? `es${NEWEST_SWC_TARGET}`
    : lower
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

/** Merges objects deeply. Arrays and other values from `over` replace. */
export function mergeOptions<T>(base: T, over: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(over)) {
    return (over === undefined ? base : over) as T
  }
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(over)) {
    result[key] = mergeOptions(result[key], value)
  }
  return result as T
}

/**
 * Transforms TypeScript and modern JavaScript with SWC, and minifies chunks.
 * The options are built from the compiler options bunchee has already read,
 * so tsconfig.json is not read again here.
 */
export function swc({
  include,
  exclude,
  compilerOptions,
  swcOptions,
  minify: minifyOptions,
}: SwcPluginOptions): Plugin {
  const filter = createFilter(include, exclude)
  const options = mergeOptions(compilerOptionsToSwc(compilerOptions), {
    ...swcOptions,
    minify: false,
    jsc: { ...swcOptions.jsc, minify: undefined },
  })

  // A module is often imported from many places, and probed for each.
  const exists = new Map<string, Promise<boolean>>()
  function isFile(path: string): Promise<boolean> {
    let result = exists.get(path)
    if (!result) {
      result = fsp.stat(path).then(
        (stats) => stats.isFile(),
        () => false,
      )
      exists.set(path, result)
    }
    return result
  }
  const directories = new Map<string, Promise<boolean>>()
  function isDirectory(path: string): Promise<boolean> {
    let result = directories.get(path)
    if (!result) {
      result = fsp.stat(path).then(
        (stats) => stats.isDirectory(),
        () => false,
      )
      directories.set(path, result)
    }
    return result
  }

  async function probe(base: string): Promise<string | null> {
    for (const extension of EXTENSIONS) {
      const path = base + extension
      if (await isFile(path)) return path
    }
    return null
  }

  return {
    name: 'swc',
    // Files appear and are renamed between the builds of watch mode.
    buildStart() {
      exists.clear()
      directories.clear()
    },
    // Resolves relative imports the way TypeScript does: with no extension, a
    // `.js` one standing for the `.ts` source, or a directory's index.
    async resolveId(id, importer) {
      if (!importer || id[0] !== '.' || !filter(importer)) return null
      const path = resolve(dirname(importer), id)
      const found = await probe(path.replace(SCRIPT_EXTENSION, ''))
      if (found) return found
      if (await isDirectory(path)) return probe(join(path, 'index'))
      return null
    },
    transform(code, id) {
      if (!filter(id) || !EXTENSIONS.includes(extname(id))) return null
      return transform(code, { ...options, filename: id })
    },
    renderChunk: minifyOptions
      ? (code) => minify(code, { ...minifyOptions, module: true })
      : undefined,
  }
}
