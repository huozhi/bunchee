import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { PackageMetadata } from './types'
import { tsExtensions, BINARY_TAG } from './constants'
import { posixRelativify } from './lib/format'

export function hasPackageJson(cwd: string) {
  return fileExists(path.resolve(cwd, 'package.json'))
}

export async function getPackageMeta(cwd: string): Promise<PackageMetadata> {
  const pkgFilePath = path.resolve(cwd, 'package.json')
  let targetPackageJson = {}
  try {
    targetPackageJson = JSON.parse(
      await fsp.readFile(pkgFilePath, { encoding: 'utf-8' }),
    )
  } catch (_) {}

  return targetPackageJson
}

export function isTypescriptFile(filename: string): boolean {
  const ext = path.extname(filename).slice(1)
  return tsExtensions.has(ext)
}

export function fileExists(filePath: string) {
  return fs.existsSync(filePath)
}

export const isNotNull = <T>(n: T | false): n is T => Boolean(n)

// TODO: add unit test
// Unlike path.basename, forcedly removing extension
export function filePathWithoutExtension(filePath: string | undefined) {
  if (!filePath) return ''

  const lastDotIndex = filePath.lastIndexOf('.')
  const lastSlashIndex = filePath.lastIndexOf('/')

  if (lastDotIndex !== -1 && lastDotIndex > lastSlashIndex) {
    return filePath.slice(0, filePath.indexOf('.', lastSlashIndex + 1))
  }

  return filePath
}

export const hasCjsExtension = (filename: string): boolean =>
  path.extname(filename) === '.cjs'

export const getMainFieldExportType = (pkg: PackageMetadata) => {
  const isEsmPkg = isESModulePackage(pkg.type)
  const mainExportType =
    isEsmPkg && pkg.main
      ? hasCjsExtension(pkg.main)
        ? 'require'
        : 'import'
      : 'require'
  return mainExportType
}

export function joinRelativePath(...segments: string[]) {
  // Normalize to forward slashes for cross-platform compatibility
  // Export paths in package.json always use POSIX-style paths
  let result = path.posix.join(...segments)
  // If the first segment starts with '.', ensure the result does too.
  if (segments[0] === '.' && !result.startsWith('.')) {
    result = './' + result
  }
  return result
}

export function isESModulePackage(packageType: string | undefined) {
  return packageType === 'module'
}

export function isBinExportPath(exportPath: string) {
  return exportPath === BINARY_TAG || exportPath.startsWith(BINARY_TAG + '/')
}

export function isTypeFile(filename: string) {
  return (
    filename.endsWith('.d.ts') ||
    filename.endsWith('.d.mts') ||
    filename.endsWith('.d.cts')
  )
}

// shared.ts -> ./shared
// shared.<export condition>.ts -> ./shared.<export condition>
// index.ts -> ./index
// index.development.ts -> ./index.development
// foo/index.ts -> ./foo
export function sourceFilenameToExportFullPath(filename: string) {
  const ext = path.extname(filename)
  const exportPath = filename.slice(0, -ext.length)

  return posixRelativify(exportPath)
}

// If the file is matching the private module convention file export path.
// './lib/_foo' -> true
// './_util/index' -> true
// './lib/_foo/bar' -> true
// './foo' -> false
export function isPrivateExportPath(exportPath: string) {
  return /\/_/.test(exportPath)
}

export function normalizePath(filePath: string) {
  return filePath.replace(/\\/g, '/')
}
