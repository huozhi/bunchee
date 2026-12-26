import { readFileSync } from 'fs'
import { dirname, join, relative } from 'path'
import { normalizePath } from '../../utils'

type Manifest = { name?: unknown; version?: unknown }

function readManifest(dir: string): Manifest | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'))
  } catch {
    return undefined
  }
}

const isPackageName = (name: unknown): name is string =>
  typeof name === 'string' && /^(?:@[\w.~-]+\/)?[\w~-][\w.~-]*$/.test(name)

export type PackagePaths = ReturnType<typeof createPackagePaths>

/**
 * Publishable paths, `<package name>/<file>`, for modules of other packages: an
 * installed dependency, or the source of a workspace package.
 */
export function createPackagePaths() {
  /** Package directory -> the name its files are written under. */
  const names = new Map<string, string>()

  // Two installed versions of a package have files at the same paths, so the
  // second one is written under a name of its own.
  function uniqueName(dir: string, name: string): string {
    const known = names.get(dir)
    if (known) return known
    const taken = new Set(names.values())
    let unique = name
    if (taken.has(unique)) {
      const version = String(readManifest(dir)?.version ?? '0.0.0')
      unique = `${name}@${version.replace(/[^\w.-]/g, '_')}`
      const versioned = unique
      for (let i = 2; taken.has(unique); i++) unique = `${versioned}-${i}`
    }
    names.set(dir, unique)
    return unique
  }

  return {
    /** Undefined when the module is not in a `node_modules` directory. */
    installed(id: string): string | undefined {
      const normalized = normalizePath(id)
      const start = normalized.lastIndexOf('/node_modules/')
      if (start === -1) return undefined
      const path = normalized.slice(start + '/node_modules/'.length)
      const name = /^((?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1]
      // A file right in `node_modules`, of no package.
      if (!name) return path
      const dir = normalized.slice(0, normalized.length - path.length) + name
      return uniqueName(dir, name) + path.slice(name.length)
    },
    /**
     * For a module of a package next to this one, by the closest package.json.
     * Undefined when that is `rootDir`'s own, or has no name to go by.
     */
    workspace(id: string, rootDir: string | undefined): string | undefined {
      for (let dir = dirname(id); dir !== rootDir; dir = dirname(dir)) {
        const manifest = readManifest(dir)
        if (manifest) {
          return isPackageName(manifest.name)
            ? `${uniqueName(normalizePath(dir), manifest.name)}/${normalizePath(relative(dir, id))}`
            : undefined
        }
        if (dir === dirname(dir)) break
      }
      return undefined
    },
  }
}
