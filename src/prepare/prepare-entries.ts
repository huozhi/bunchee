import { existsSync } from 'fs'
import path from 'path'
import {
  BINARY_TAG,
  optimizeConventions,
  specialExportConventions,
} from '../constants'
import {
  isTestSource,
  listSourceFiles,
  withoutIndex,
} from '../lib/source-files'

// For `prepare` command
export async function collectSourceEntries(sourceFolderPath: string) {
  /** `$binary/<name>` -> source */
  const bins = new Map<string, string>()
  /** `./<name>` or `./<name>.<condition>` -> source */
  const exportsEntries = new Map<string, string>()
  if (!existsSync(sourceFolderPath)) return { bins, exportsEntries }

  const sources = await listSourceFiles(sourceFolderPath)
  for (const file of sources.files) {
    if (isTestSource(file) || /(?:^|\/)_/.test(file)) continue
    const name = withoutIndex(file.slice(0, -path.extname(file).length))
    const condition = path.extname(name).slice(1)
    const isBin = /^bin(?:[/.]|$)/.test(name)
    // Outputs for `development` and `production` are left to the author to
    // declare, and a command has no conditions.
    if (optimizeConventions.has(condition)) continue
    if (isBin && specialExportConventions.has(condition)) continue
    sources.find(name) // Throws if there is another source for it.
    const source = path.join(sourceFolderPath, file)
    if (isBin) {
      bins.set(name.replace(/^bin/, BINARY_TAG), source)
    } else {
      exportsEntries.set(name === '.' ? './index' : `./${name}`, source)
    }
  }
  return { bins, exportsEntries }
}
