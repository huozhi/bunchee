import type { Plugin } from 'rollup'
import { isBuiltin } from 'module'
import path from 'path'
import type { PackageMetadata } from '../types'
import { logger } from '../logger'
import { normalizePath } from '../utils'

/** `@scope/name/sub` → `@scope/name`; undefined when it is not a package. */
export function getPackageName(specifier: string): string | undefined {
  // `#internal`, and schemes such as `node:`, `bun:` or `https:`, are not
  // packages, nor are paths and rollup's virtual modules.
  if (/^[./\\#\0]|^[^/]*:/.test(specifier)) return undefined
  const [scope, name] = specifier.split('/')
  if (!scope.startsWith('@')) return scope
  return name ? `${scope}/${name}` : undefined
}

/** The packages that installing this one brings along, or asks for. */
export function declaredPackages(pkg: PackageMetadata): Set<string> {
  return new Set(
    [
      pkg.dependencies,
      pkg.peerDependencies,
      pkg.peerDependenciesMeta,
      pkg.optionalDependencies,
    ].flatMap((field) => Object.keys(field ?? {})),
  )
}

function typesPackageName(name: string) {
  return `@types/${name.replace(/^@/, '').replace('/', '__')}`
}

/**
 * Warns about packages the output imports that installing this package does not
 * bring along. They work here when they happen to be installed, and break for
 * whoever installs the published package.
 *
 * Looks at the written chunks rather than at resolution, so an import that is
 * tree-shaken away does not count.
 */
export function undeclaredImportsPlugin({
  cwd,
  pkg,
  external,
  dts,
  reported,
}: {
  cwd: string
  pkg: PackageMetadata
  /** What the user marked as external, which is taken as intended. */
  external: string[]
  dts: boolean
  /** Packages warned about already, shared by every graph of the build. */
  reported: Set<string>
}): Plugin {
  const declared = declaredPackages(pkg)

  function isDeclared(specifier: string, name: string) {
    return (
      isBuiltin(specifier) ||
      name === pkg.name ||
      // Added by the transform, with a warning of its own.
      name === '@swc/helpers' ||
      declared.has(name) ||
      (dts && declared.has(typesPackageName(name))) ||
      external.some((id) => specifier === id || specifier.startsWith(id + '/'))
    )
  }

  return {
    name: 'bunchee:undeclared-imports',
    writeBundle(_, bundle) {
      const importers = new Map<string, string | undefined>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const specifier of [...chunk.imports, ...chunk.dynamicImports]) {
          if (specifier in bundle) continue
          const name = getPackageName(specifier)
          if (!name || reported.has(name) || isDeclared(specifier, name)) {
            continue
          }
          reported.add(name)
          const importer = chunk.moduleIds.find((id) => {
            const info = this.getModuleInfo(id)
            return (
              info?.importedIds.includes(specifier) ||
              info?.dynamicallyImportedIds.includes(specifier)
            )
          })
          importers.set(name, importer)
        }
      }
      if (importers.size === 0) return

      const lines = [...importers].map(([name, importer]) => {
        const from =
          importer && path.isAbsolute(importer)
            ? ` from ${normalizePath(path.relative(cwd, importer))}`
            : ''
        const note = pkg.devDependencies?.[name]
          ? ' (only in devDependencies)'
          : ''
        return `  ${name}${from}${note}`
      })
      logger.warn(
        [
          `The ${dts ? 'type declarations import' : 'build output imports'} packages that package.json does not declare:`,
          ...lines,
          'They will be missing when your package is installed. Add them to "dependencies" or "peerDependencies", or pass --external if the runtime provides them.',
        ].join('\n'),
      )
    },
  }
}
