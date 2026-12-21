import { existsSync } from 'fs'
import { BINARY_TAG } from '../constants'
import { isTestSource, listSourceFiles } from '../lib/source-files'
import { collectSourceEntriesByExportPath } from '../entries'
import { sourceFilenameToExportFullPath } from '../utils'

// For `prepare` command
export async function collectSourceEntries(sourceFolderPath: string) {
  const bins = new Map<string, string>()
  const exportsEntries = new Map<string, Record<string, string>>()
  if (!existsSync(sourceFolderPath)) {
    return {
      bins,
      exportsEntries,
    }
  }

  const sources = await listSourceFiles(sourceFolderPath)
  const srcMatches = sources.files.filter(
    (file) => !isTestSource(file) && !/(?:^|\/)_/.test(file),
  )
  const binMatches = srcMatches.filter((file) => file.startsWith('bin/'))

  for (const file of binMatches) {
    // convert relative path to export path
    const exportPath = sourceFilenameToExportFullPath(file)
    const binExportPath = exportPath.replace(/^\.[\//]bin/, BINARY_TAG)
    collectSourceEntriesByExportPath(
      sourceFolderPath,
      sources,
      binExportPath,
      bins,
      exportsEntries,
    )
  }

  for (const file of srcMatches) {
    const binExportPath = file
      .replace(/^bin/, BINARY_TAG)
      // Remove index.<ext> to [^index].<ext> to build the export path
      .replace(/(\/index)?\.[^/]+$/, '')

    collectSourceEntriesByExportPath(
      sourceFolderPath,
      sources,
      binExportPath,
      bins,
      exportsEntries,
    )
  }

  return {
    bins,
    exportsEntries,
  }
}
