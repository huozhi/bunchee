import path from 'path'
import { SRC } from '../constants'
import type { ParsedExportsInfo } from '../exports'
import { fileExists } from '../utils'

export type CssExport = {
  exportPath: string
  source: string
  /** Absolute paths of the files to write. */
  files: string[]
}

export const isCssFile = (file: string) => file.endsWith('.css')

/**
 * Takes the exports that are CSS files out of the parsed ones, which are built
 * as JavaScript, and finds the source of each:
 *
 *   "./style.css": "./dist/style.css"   → src/style.css
 *   "./button": { "style": "./dist/button.css", … }   → src/button.css
 */
export function takeCssExports(
  parsedExportsInfo: ParsedExportsInfo,
  cwd: string,
): { cssExports: CssExport[]; missing: string[] } {
  const cssExports: CssExport[] = []
  const missing: string[] = []
  for (const [exportPath, targets] of [...parsedExportsInfo]) {
    const cssTargets = targets.filter((target) => isCssFile(target.path))
    if (!cssTargets.length) continue

    const rest = targets.filter((target) => !isCssFile(target.path))
    if (rest.length) parsedExportsInfo.set(exportPath, rest)
    else parsedExportsInfo.delete(exportPath)

    const name = exportPath.replace(/\.css$/, '')
    const source = [`${name}.css`, `${name}/index.css`]
      .map((file) => path.resolve(cwd, SRC, file))
      .find(fileExists)
    if (!source) {
      missing.push(exportPath)
      continue
    }
    const files = new Set(
      cssTargets.map((target) => path.resolve(cwd, target.path)),
    )
    if (files.has(source)) {
      throw new Error(
        `The export "${exportPath}" points at its own source ${path.relative(cwd, source)}. Point it at a file in dist.`,
      )
    }
    cssExports.push({ exportPath, source, files: [...files] })
  }
  return { cssExports, missing }
}
