import type { Plugin } from 'rollup'
import { createHash } from 'node:crypto'
import { relative, sep } from 'node:path'
import { type FilterPattern, createFilter } from '@rollup/pluginutils'
import { bundleCss, type CssBundleOptions } from '../css/bundle'
import { minifyCss } from '../css/minify'
import { logger } from '../logger'

const helpers = {
  cssImport: {
    // Prefer a constructable stylesheet adopted by the document: it is not an
    // inline <style> element, so a Content-Security-Policy without
    // 'unsafe-inline' in style-src does not block it, and no nonce is needed.
    // replaceSync drops @import rules, so CSS using them, and environments
    // without adoptedStyleSheets, fall back to a <style> element.
    // A bundle can be evaluated more than once in one document (Jest
    // automocks and resetModules, HMR, duplicate copies of a package), so
    // each sheet or <style> records the ID of the package stylesheet revision.
    // The helper is injected after transpilation: keep it ES5.
    // have to assign r.type = 'text/css' to make it work in Safari
    global: `\
function __insertCSS(code, id) {
  if (!code || typeof document == 'undefined') return
  var i
  if (
    code.indexOf('@import') < 0 &&
    typeof CSSStyleSheet == 'function' &&
    'adoptedStyleSheets' in document &&
    'replaceSync' in CSSStyleSheet.prototype
  ) {
    try {
      var sheets = document.adoptedStyleSheets
      for (i = 0; id && i < sheets.length; i++) if (sheets[i].__bcss === id) return
      var sheet = new CSSStyleSheet()
      sheet.replaceSync(code)
      sheet.__bcss = id
      document.adoptedStyleSheets = sheets.concat(sheet)
      return
    } catch (e) {}
  }
  var head = document.head || document.getElementsByTagName('head')[0]
  var styles = head.getElementsByTagName('style')
  for (i = 0; id && i < styles.length; i++) if (styles[i].__bcss === id) return
  var style = document.createElement('style')
  style.type = 'text/css'
  style.__bcss = id
  head.appendChild(style)
  ;style.styleSheet ? (style.styleSheet.cssText = code) : style.appendChild(document.createTextNode(code))
}
`,
    create(code: string, id?: string) {
      return `__insertCSS(${JSON.stringify(code)}${id ? `, ${JSON.stringify(id)}` : ''});`
    },
  },
  cssAssertionImport: {
    global: '',
    create(code: string) {
      return `\
const sheet = new CSSStyleSheet()
sheet.replaceSync(${JSON.stringify(code)})
export default sheet`
    },
  },
} as const

/** @internal Exposed for tests. */
export const insertCssHelper = helpers.cssImport.global

export function inlineCss(options: {
  cwd?: string
  packageName?: string
  packageVersion?: string
  /** Finds the CSS of an `@import` of a package. */
  resolvePackage?: CssBundleOptions['resolvePackage']
  skip?: boolean
  exclude?: FilterPattern
}): Plugin {
  const cssIds = new Set<string>()
  const filter = createFilter(['**/*.css'], options.exclude ?? [])
  // Follow up for rollup 4 for better support of assertion support https://github.com/rollup/rollup/issues/4818

  return {
    name: 'inline-css',
    transform: {
      order: 'post',
      handler(code, id) {
        if (!filter(id)) return
        if (options.skip) return ''
        const cssCode = minifyCss(
          bundleCss(
            id,
            {
              resolvePackage: options.resolvePackage ?? (() => undefined),
              onFile: (file) => {
                if (file !== id) this.addWatchFile(file)
              },
              warn: (message) => logger.warn(message),
              keepUrls: true,
            },
            code,
          ),
        )
        // Without a package identity, independent builds can have the same
        // relative path and CSS. Preserve insertion order in that case.
        const styleId =
          options.packageName && options.cwd
            ? createHash('sha256')
                .update(
                  JSON.stringify([
                    options.packageName,
                    options.packageVersion,
                    relative(options.cwd, id).split(sep).join('/'),
                    cssCode,
                  ]),
                )
                .digest('hex')
                .slice(0, 24)
            : undefined
        cssIds.add(id)
        return {
          code: helpers.cssImport.create(cssCode, styleId),
          map: { mappings: '' },
        }
      },
    },
    renderChunk: {
      order: 'pre',
      handler(code, chunk) {
        if (!Object.keys(chunk.modules).some((id) => cssIds.has(id))) return

        return {
          code: `${helpers.cssImport.global}\n${code}`,
          map: { mappings: '' },
        }
      },
    },
  }
}
