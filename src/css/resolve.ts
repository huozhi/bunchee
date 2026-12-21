import { createRequire } from 'module'
import path from 'path'
import {
  declaredPackages,
  getPackageName,
} from '../plugins/undeclared-imports-plugin'
import type { BundleConfig, PackageMetadata } from '../types'
import { normalizePath } from '../utils'
import { isCssFile } from './exports'

/**
 * Finds the file of an `@import` of a package. The rule is the one for
 * JavaScript: dependencies stay imports, for which this returns undefined.
 */
export function createPackageResolver({
  cwd,
  pkg,
  external,
  warn,
}: {
  cwd: string
  pkg: PackageMetadata
  external: BundleConfig['external']
  warn(message: string): void
}) {
  const declared = declaredPackages(pkg)
  return (specifier: string, importer: string): string | undefined => {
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
      `Could not find a CSS file for "${specifier}", imported by ${normalizePath(path.relative(cwd, importer))}. The @import is left in the output.`,
    )
    return undefined
  }
}
