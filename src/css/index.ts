import { createHash } from 'crypto'
import { readFileSync } from 'fs'
import { createRequire } from 'module'
import path from 'path'
import type { Plugin } from 'rollup'
import { commonRootDir } from '../lib/common-root'
import { logger } from '../logger'
import {
  declaredPackages,
  getPackageName,
} from '../plugins/undeclared-imports-plugin'
import type { BuildContext, BundleConfig, MergedRollupConfig } from '../types'
import { normalizePath } from '../utils'
import { bundleCss, minifyCss, replaceAssets } from './bundle'
import { isCssFile } from './exports'

/**
 * The CSS files among the exports, as one more rollup build: that gives them
 * the cleaning, watching and error reporting of the others. The modules are
 * empty, and the chunks are replaced with the CSS.
 */
export function buildCssConfig(
  bundleConfig: BundleConfig,
  buildContext: BuildContext,
): MergedRollupConfig | undefined {
  const { cssExports } = buildContext
  if (!cssExports.length) return undefined

  const files = cssExports.flatMap((item) => item.files)
  return {
    input: Object.fromEntries(
      cssExports.map(({ source }, index) => [`css${index}`, source]),
    ),
    plugins: [cssExportsPlugin(bundleConfig, buildContext)],
    // Every module is empty here.
    onwarn(warning, warn) {
      if (warning.code !== 'EMPTY_BUNDLE') warn(warning)
    },
    output: [
      {
        dir: commonRootDir(files.map((file) => path.dirname(file))),
        format: 'es',
      },
    ],
  }
}

function cssExportsPlugin(
  { external, minify }: BundleConfig,
  { cwd, pkg, cssExports, pluginContext }: BuildContext,
): Plugin {
  const bundled = new Map<string, string>()
  const declared = declaredPackages(pkg)
  const warned = new Set<string>()
  const displayPath = (file: string) => normalizePath(path.relative(cwd, file))

  function warn(message: string) {
    if (warned.has(message)) return
    warned.add(message)
    logger.warn(message)
  }

  /** The same rule as for JavaScript: dependencies stay imports. */
  function resolvePackage(specifier: string, importer: string) {
    const name = getPackageName(specifier)
    const isExternal =
      external !== null &&
      name !== undefined &&
      (declared.has(name) || Boolean(external?.includes(name)))
    if (isExternal) return undefined
    try {
      const file = createRequire(importer).resolve(specifier)
      if (isCssFile(file)) return file
    } catch {}
    warn(
      `"${specifier}" is imported by ${displayPath(importer)}, but is neither a CSS file bunchee can find nor declared in package.json. The @import is left in the output.`,
    )
    return undefined
  }

  return {
    name: 'css-exports',
    load(id) {
      const css = bundleCss(id, {
        resolvePackage,
        onFile: (file) => this.addWatchFile(file),
        warn: (message) => warn(message.split(cwd + path.sep).join('')),
      })
      bundled.set(id, css)
      return { code: 'export {}', moduleSideEffects: false }
    },
    generateBundle({ dir }, bundle) {
      for (const fileName of Object.keys(bundle)) delete bundle[fileName]

      const emitted = new Set<string>()
      const emit = (file: string, source: string | Uint8Array) => {
        if (emitted.has(file)) return
        emitted.add(file)
        this.emitFile({
          type: 'asset',
          fileName: normalizePath(path.relative(dir!, file)),
          source,
        })
      }
      for (const { exportPath, source, files } of cssExports) {
        for (const file of files) {
          // Assets are written next to the CSS that uses them.
          let css = replaceAssets(bundled.get(source)!, (asset) => {
            const content = readFileSync(asset)
            const { name, ext } = path.parse(asset)
            const hash = createHash('sha256')
              .update(content)
              .digest('hex')
              .slice(0, 8)
            const fileName = `${name}-${hash}${ext}`
            emit(path.join(path.dirname(file), fileName), content)
            return `./${fileName}`
          })
          if (minify) css = minifyCss(css)
          emit(file, css)
          pluginContext.outputState.addFile({
            exportPath,
            fileName: displayPath(file),
            sourceFileName: normalizePath(source),
            size: Buffer.byteLength(css),
          })
        }
      }
    },
  }
}

/**
 * Whether consumers' bundlers may drop `import '<package>/style.css'`, which
 * has no other use than its side effect.
 */
export function dropsCssImports(sideEffects: boolean | string[] | undefined) {
  if (sideEffects === false) return true
  return (
    Array.isArray(sideEffects) &&
    !sideEffects.some((pattern) => /css|\*$/.test(pattern))
  )
}
