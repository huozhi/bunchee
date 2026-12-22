import { posix } from 'path'
import { glob } from 'tinyglobby'
import { availableExtensions, specialExportConventions } from '../constants'
import { normalizePath } from '../utils'

/** The modules in a source directory, listed once and looked up from there. */
export type SourceFiles = {
  /** Paths relative to the directory, with `/`. Hidden ones are left out. */
  files: string[]
  /**
   * The source of a path without extension: `foo.ts` or `foo/index.ts` for
   * `foo`, and `foo.browser.ts` or `foo/index.browser.ts` for `foo.browser`.
   */
  find(subpath: string): string | undefined
}

export async function listSourceFiles(directory: string): Promise<SourceFiles> {
  const extensions = [...availableExtensions].join(',')
  const matches = await glob(`**/*.{${extensions}}`, {
    cwd: directory,
    dot: true,
    expandDirectories: false,
  })
  const files = matches.map(normalizePath).sort()

  const bySubpath = new Map<string, string[]>()
  for (const file of files) {
    if (isTestSource(posix.basename(file))) continue
    const name = file.slice(0, -posix.extname(file).length)
    for (const subpath of new Set([name, withoutIndex(name)])) {
      bySubpath.set(subpath, [...(bySubpath.get(subpath) ?? []), file])
    }
  }
  return {
    files: files.filter((file) => !/(?:^|\/)\./.test(file)),
    find(subpath) {
      // `./foo/` is the same as `./foo`.
      const found = bySubpath.get(posix.normalize(subpath).replace(/\/$/, ''))
      if (found && found.length > 1) {
        throw new Error(
          `Conflicted entry files found for entries: ${found.map((file) => './' + file).join(', ')}`,
        )
      }
      return found?.[0]
    },
  }
}

/** `foo/index` -> `foo`, `foo/index.browser` -> `foo.browser`, `index` -> `.` */
export function withoutIndex(name: string): string {
  const directory = posix.dirname(name)
  const [base, ...suffix] = posix.basename(name).split('.')
  if (base !== 'index') return name
  if (suffix.length === 0) return directory
  const isCondition =
    suffix.length === 1 && specialExportConventions.has(suffix[0])
  return isCondition && directory !== '.' ? `${directory}.${suffix[0]}` : name
}

/** Whether a file is in a private directory, or is a private module itself. */
export function isPrivateSource(file: string): boolean {
  const [name, directory = ''] = file.split('/').reverse()
  return name.startsWith('_') || directory.startsWith('_')
}

/** Whether a file is a test, or in a directory of tests or mocks. */
export function isTestSource(file: string): boolean {
  return (
    /(?:^|\/)__(?:tests|mocks)__\//.test(file) ||
    /\.(?:test|spec)\.[^/]*$/.test(file)
  )
}
