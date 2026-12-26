import fs from 'fs'
import { dirname, resolve, sep } from 'path'
import { SRC } from '../../constants'
import type { OutputOptions } from 'rollup'
import type { BundleConfig, Entries, PackageMetadata } from '../../types'
import type { BuildMode } from '../types'
import { bundledMode } from '../bundled'
import { commonRootDir } from '../../lib/common-root'
import { logger } from '../../logger'
import { getOutputs } from '../../exports'
import { createClaimRegistry } from './claims'
import { createPackagePaths } from './packages'
import {
  createUnbundleFileNames,
  getConditionSuffix,
  unbundleError,
  VENDOR_DIR,
} from './paths'
import { unbundleConflictErrors, unbundleOutputGuard } from './output-guard'
import { unbundledNativeAddon } from './native-addon'
import { createOutputState } from '../../plugins/output-state-plugin'

/** All unbundle policy and per-build state live behind this adapter. */
export function createUnbundleMode(options: BundleConfig): BuildMode {
  if (options.file)
    throw unbundleError(
      'BUNCHEE_UNBUNDLE_SINGLE_OUTPUT',
      'Unbundle needs package.json exports to define output paths. Remove -o/--output.',
    )

  const claims = createClaimRegistry({ watch: options.watch })
  const packages = createPackagePaths()
  let manifest: PackageMetadata = {}
  // Build-wide roots. Every graph maps a module to the same path, so a graph
  // whose entries all live in a subdirectory (a `react-server` subpath, say)
  // still places shared modules where the default graph does.
  let rootDir: string | undefined
  let srcRoot: string | undefined
  /**
   * Output format and extension -> deepest directory holding every such entry
   * file. Keyed by both, as `dist/es/index.js` and `dist/cjs/index.js` need
   * internal modules of their own.
   */
  const outRoots = new Map<string, string>()
  const outputExtension = (file: string) =>
    /\.d\.[cm]?ts$|\.[cm]?js$/.exec(file)?.[0] ?? ''
  const outputKind = (format: OutputOptions['format'], ext: string) =>
    `${format}|${ext}`
  const computeRoots = (entries: Entries) => {
    const cwd = rootDir ?? process.cwd()
    const sources = Object.values(entries).map((entry) => entry.source)
    // Like tsc's rootDir: mirror `src/` whenever every entry lives in it, so
    // a module's path does not depend on which entries happen to exist.
    const conventional = resolve(cwd, SRC)
    srcRoot = commonRootDir([
      ...sources.map((source) => dirname(source)),
      ...(sources.every((source) => source.startsWith(conventional + sep))
        ? [conventional]
        : []),
    ])
    const dirsByKind = new Map<string, string[]>()
    for (const { file, format } of [
      ...getOutputs(entries, manifest, cwd, false),
      ...getOutputs(entries, manifest, cwd, true),
    ]) {
      const ext = outputExtension(file)
      if (!ext) continue
      const kind = outputKind(format, ext)
      const dirs = dirsByKind.get(kind) ?? []
      dirs.push(dirname(file))
      dirsByKind.set(kind, dirs)
    }
    outRoots.clear()
    for (const [kind, dirs] of dirsByKind)
      outRoots.set(kind, commonRootDir(dirs))
  }
  return {
    resolveInput(cwd, entry) {
      rootDir = fs.existsSync(cwd) ? fs.realpathSync(cwd) : cwd
      return {
        cwd: rootDir,
        entry: entry && fs.existsSync(entry) ? fs.realpathSync(entry) : entry,
      }
    },
    validatePackage(pkg) {
      manifest = pkg
      if (!pkg.exports && !pkg.bin)
        throw unbundleError(
          'BUNCHEE_UNBUNDLE_NO_EXPORTS',
          'Unbundle requires package.json exports or bin entries. Define them instead of relying on main/module or an inferred CLI output.',
        )
    },
    selectEntries(entries, declared) {
      // Discovery also finds private shared modules (`_internal/`, `lib/_x`)
      // and turns them into entries so bundled builds can split them out.
      // Here they are ordinary reachable modules, not public entrypoints.
      const declaredTargets = new Set(
        [...declared.values()].flatMap((targets) =>
          targets.map((target) => target.path),
        ),
      )
      const selected: Entries = {}
      for (const [name, entry] of Object.entries(entries))
        if (entry.targets.some((target) => declaredTargets.has(target.path)))
          selected[name] = entry
      if (!Object.keys(selected).length)
        throw unbundleError(
          'BUNCHEE_UNBUNDLE_NO_ENTRIES',
          'No unbundle entries found. Define package.json exports and matching source files.',
        )
      computeRoots(selected)
      return selected
    },
    createOutputState: (entries) =>
      createOutputState({ entries, summarizeInternal: true }),
    graphShape: (env, target) => [
      ...bundledMode.graphShape(env, target),
      getConditionSuffix(target),
    ],
    oneOutputPerSource: true,
    inputPlugins() {
      return [unbundleConflictErrors()]
    },
    nativeAddonPlugin: unbundledNativeAddon,
    configureOutput(output, _sources, files, target) {
      const ext = outputExtension(target.path)
      const dir = commonRootDir([
        outRoots.get(outputKind(output.format, ext)) ?? output.dir!,
        ...[...files.values()].map(dirname),
      ])
      const chunkClaims = claims.forOutput(output.format)
      const preserved = {
        ...output,
        dir,
        preserveModules: true,
        plugins: [unbundleOutputGuard(chunkClaims, claims.forOutput())],
        entryFileNames: createUnbundleFileNames({
          dir,
          srcRoot: srcRoot!,
          rootDir,
          outputFilesBySource: files,
          ext,
          suffix: getConditionSuffix(target),
          packages,
          claims: chunkClaims,
        }),
      }
      delete preserved.manualChunks
      delete preserved.chunkFileNames
      return preserved
    },
    finish({ pkg, pluginContext }) {
      const vendored = new Set(
        pluginContext.outputState
          .getInternalFiles()
          .filter((file) => file.fileName.startsWith(VENDOR_DIR))
          .map((file) => file.source),
      ).size
      if (vendored)
        logger.info(
          `${vendored} ${vendored === 1 ? 'module' : 'modules'} from other packages ${vendored === 1 ? 'was' : 'were'} inlined to _vendor/`,
        )
      // A hint, not a problem: without the field, consumers simply treat every
      // module as side-effectful, which is safe.
      if (pkg.sideEffects === undefined)
        logger.info(
          'Unbundle output keeps individual modules. Consider setting "sideEffects": false or listing side-effectful files (for example CSS) in package.json.',
        )
    },
  }
}
