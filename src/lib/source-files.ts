import { posix } from 'path'
import { glob } from 'tinyglobby'
import { availableExtensions, runtimeExportConventions } from '../constants'
import { normalizePath } from '../utils'

/** The modules in a source directory, listed once and looked up from there. */
export type SourceFiles = {
  /** Paths relative to the directory, with `/`. Hidden ones are left out. */
  files: string[]
  /**
   * The files that can be the source of a path without extension: `foo.ts` and
   * `foo/index.ts` for `foo`, and those of a runtime, such as
   * `foo.react-server.ts`.
   */
  find(subpath: string): string[]
}

export async function listSourceFiles(directory: string): Promise<SourceFiles> {
  const extensions = [...availableExtensions].join(',')
  const matches = await glob(`**/*.{${extensions}}`, {
    cwd: directory,
    dot: true,
    expandDirectories: false,
  })
  const files = matches.map(normalizePath)

  const bySubpath = new Map<string, string[]>()
  const add = (subpath: string, file: string) => {
    const found = bySubpath.get(subpath)
    if (found) found.push(file)
    else bySubpath.set(subpath, [file])
  }
  for (const file of files) {
    const withoutExtension = file.slice(0, -posix.extname(file).length)
    const names = [withoutExtension]
    const runtime = posix.extname(withoutExtension).slice(1)
    if (runtimeExportConventions.has(runtime)) {
      names.push(withoutExtension.slice(0, -runtime.length - 1))
    }
    for (const name of names) {
      add(name, file)
      if (posix.basename(name) === 'index') {
        add(posix.dirname(name), file)
      }
    }
  }
  return {
    files: files.filter((file) => !/(?:^|\/)\./.test(file)),
    // `./foo/` is the same as `./foo`.
    find: (subpath) =>
      bySubpath.get(posix.normalize(subpath).replace(/\/$/, '')) ?? [],
  }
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
