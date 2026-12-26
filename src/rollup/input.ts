import type { Plugin } from 'rollup'
import { type Options as SwcOptions } from '@swc/core'
import { BuildContext, BundleOptions, CustomRollupInputOptions } from '../types'
import type { Output } from '../exports'
import { isBinExportPath, isESModulePackage, isNotNull } from '../utils'
import { normalizeExportPath } from '../entries'
import { getDefinedInlineVariables } from '../env'
import { posix } from 'path'
import { wasm } from '@rollup/plugin-wasm'
import commonjs from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import replace from '@rollup/plugin-replace'
import preserveDirectives from 'rollup-preserve-directives'
import { esmShim } from '../plugins/esm-shim'
import { createPackageResolver } from '../css/resolve'
import { logger } from '../logger'
import { inlineCss } from '../plugins/inline-css'
import { rawContent } from '../plugins/raw-plugin'
import { aliasEntries, getAliasFormat } from '../plugins/alias-plugin'
import { prependShebang } from '../plugins/prepend-shebang'
import { swcHelpersWarningPlugin } from '../plugins/swc-helpers-warning-plugin'
import { renamedImportsPlugin } from '../plugins/renamed-imports-plugin'
import { undeclaredImportsPlugin } from '../plugins/undeclared-imports-plugin'
import { swc, toSwcTarget } from '../plugins/swc'
import { createDeclarationEmitter, dts } from '../dts'
import {
  availableESExtensionsRegex,
  disabledWarnings,
  nodeResolveExtensions,
} from '../constants'

const swcMinifyOptions = {
  compress: {
    directives: false,
  },
  format: {
    comments: 'some',
  },
  mangle: {
    toplevel: true,
  },
} as const

function createDtsPlugin(
  buildContext: BuildContext,
  respectExternal: boolean | undefined,
): Plugin {
  const {
    cwd,
    entries,
    tsOptions: { tsConfigPath, tsCompilerOptions, declarationFiles },
  } = buildContext
  const sources = new Set<string>()
  for (const entry of Object.values(entries)) {
    if (/\.([cm]?ts|tsx|[cm]?js|jsx)$/.test(entry.source))
      sources.add(entry.source)
  }
  const emitter = createDeclarationEmitter({
    cwd,
    tsConfigPath,
    // Global declarations the tsconfig includes are part of every program.
    files: [...sources, ...(declarationFiles?.() ?? [])],
    compilerOptions: {
      noEmitOnError: false,
      checkJs: false,
      skipLibCheck: true,
      // preserveSymlinks should always be set to false to avoid issues with
      // resolving types from <reference> from node_modules
      preserveSymlinks: false,
      target: 'ESNext',
      ...(!tsCompilerOptions?.jsx && { jsx: 'react-jsx' }),
    },
  })
  // Start the compiler now: it runs in a process of its own, so it works
  // alongside the JS graphs instead of after them. A failure surfaces when the
  // first declaration graph waits for it.
  emitter.ensure().catch(() => {})
  return dts({
    emitter,
    respectExternal,
    resolveOptions: {
      paths: tsCompilerOptions?.paths,
      pathsBase: tsCompilerOptions?.pathsBasePath ?? tsCompilerOptions?.baseUrl,
      baseUrl: tsCompilerOptions?.baseUrl,
    },
  })
}

export async function buildInputConfig(
  bundleConfig: BundleOptions,
  /** An output of the graph, as all of them take the same input options. */
  { source: entry, file, format, target }: Output,
  buildContext: BuildContext,
  dts: boolean,
  /**
   * Every input of this shared rollup build. Sibling entries live in the same
   * module graph, so they are not externalized and rollup emits the
   * cross-entry imports itself.
   */
  mergedInputs: Record<string, string>,
): Promise<CustomRollupInputOptions> {
  const {
    entries,
    pkg,
    cwd,
    tsOptions: { tsConfigPath, tsCompilerOptions },
    browserslistConfig,
    pluginContext,
  } = buildContext
  // A merged build can hold bin and non-bin entries at once, so the shebang is
  // driven by which of its inputs are bin sources rather than by one entry.
  const binSources = new Set(
    Object.entries(entries)
      .filter(([exportPath]) => isBinExportPath(exportPath))
      .map(([, condition]) => condition.source),
  )
  const mergedSources = new Set(Object.values(mergedInputs))

  const hasNoExternal = bundleConfig.external === null
  const externals = hasNoExternal
    ? []
    : [pkg.peerDependencies, pkg.dependencies, pkg.peerDependenciesMeta]
        .filter(<T>(n?: T): n is T => Boolean(n))
        .map((o: { [key: string]: any }): string[] => Object.keys(o))
        .reduce((a: string[], b: string[]) => a.concat(b), [])
        .concat(bundleConfig.external ?? [])

  for (const [exportImportPath, exportCondition] of Object.entries(entries)) {
    const entryFilePath = exportCondition.source
    if (entryFilePath !== entry) {
      // Self-referencing subpath imports (`<pkg>/<subpath>`) stay external:
      // rollup cannot resolve them and Node picks the condition.
      externals.push(
        posix.join(pkg.name || '', normalizeExportPath(exportImportPath)),
      )
      // A sibling's source is external unless it is an input of this graph.
      if (!mergedSources.has(entryFilePath)) {
        externals.push(entryFilePath)
      }
    }
  }

  const inlineDefinedValues = getDefinedInlineVariables(
    bundleConfig.env || [],
    target,
  )

  const { useTypeScript } = buildContext
  const { runtime, target: jscTarget, minify: shouldMinify } = bundleConfig
  const hasSpecifiedTsTarget = Boolean(
    tsCompilerOptions?.target && tsConfigPath,
  )

  const swcParserConfig: import('@swc/types').ParserConfig = {
    syntax: useTypeScript ? 'typescript' : 'ecmascript',
    [useTypeScript ? 'tsx' : 'jsx']: true,
    exportDefaultFrom: true,
    decorators: true,
  } as const

  const hasBrowserslistConfig = !!(browserslistConfig && !hasSpecifiedTsTarget)
  const sourceMap = bundleConfig.sourcemap
  const swcOptions = {
    jsc: {
      ...(!hasSpecifiedTsTarget &&
        !hasBrowserslistConfig && {
          target: toSwcTarget(jscTarget),
        }),
      loose: true, // Use loose mode
      externalHelpers: true,
      parser: swcParserConfig,
    },
    sourceMaps: sourceMap,
    inlineSourcesContent: false,
    isModule: true,
    ...(hasBrowserslistConfig && {
      env: {
        targets: browserslistConfig,
      },
    }),
  } satisfies SwcOptions

  const sizePlugin = pluginContext.outputState.plugin(cwd)

  // common plugins for both dts and ts assets that need to be processed

  const aliasFormat = getAliasFormat({
    dts,
    file,
    format,
    isESMPkg: isESModulePackage(pkg.type),
  })

  const aliasPlugin = aliasEntries({
    entries,
    format: aliasFormat,
    isESMPkg: isESModulePackage(pkg.type),
    target,
    dts,
    cwd,
    // The plugin only rewrites references to entries this build does not
    // own; rollup emits the rest as chunk imports.
    mergedSources,
  })
  const modePlugins = buildContext.mode.inputPlugins(
    buildContext,
    dts,
    mergedInputs,
    target,
  )
  const undeclaredImports = undeclaredImportsPlugin({
    cwd,
    pkg,
    external: bundleConfig.external ?? [],
    dts,
    reported: pluginContext.undeclaredImports,
  })
  const commonPlugins = [json(), sizePlugin, undeclaredImports]

  const typesPlugins: (Plugin | false)[] = [
    ...modePlugins,
    aliasPlugin,
    // JSON modules are typed by the declaration plugin, not turned into code.
    sizePlugin,
    undeclaredImports,
    inlineCss({ skip: true }),
  ]

  if (dts && useTypeScript) {
    // One plugin, and so one compiler run, for every declaration graph of
    // this package build. Scoped to the BuildContext so repeated in-process
    // builds and separate watchers do not share stale declarations.
    pluginContext.dtsPlugin ??= createDtsPlugin(
      buildContext,
      bundleConfig.dts && bundleConfig.dts.respectExternal,
    )
    typesPlugins.push(pluginContext.dtsPlugin)
  }

  const plugins: Plugin[] = (
    dts
      ? typesPlugins
      : [
          ...modePlugins,
          ...commonPlugins,
          !!bundleConfig.watch && renamedImportsPlugin(),
          preserveDirectives(),
          aliasPlugin,
          inlineCss({
            cwd,
            packageName: pkg.name,
            packageVersion: pkg.version,
            resolvePackage: createPackageResolver({
              cwd,
              pkg,
              // No bundler reads CSS inside JavaScript, so nothing is left to it.
              external: null,
              warn: (message) => logger.warn(message),
            }),
            exclude: /node_modules/,
          }),
          rawContent({ exclude: /node_modules/ }),
          buildContext.mode.nativeAddonPlugin(),
          binSources.size > 0 && prependShebang(binSources),
          replace({
            values: inlineDefinedValues,
            preventAssignment: true,
          }),
          nodeResolve({
            preferBuiltins: runtime === 'node',
            extensions: nodeResolveExtensions,
          }),
          esmShim(),
          wasm(),
          swc({
            include: availableESExtensionsRegex,
            exclude: 'node_modules',
            compilerOptions: tsCompilerOptions,
            swcOptions,
            minify: shouldMinify
              ? { ...swcMinifyOptions, sourceMap }
              : undefined,
          }),
          commonjs({
            exclude: bundleConfig.external || null,
            // Deal with mixed ESM and CJS modules, such as calling require() in ESM.
            // For relative paths, the module will be bundled;
            // For external libraries, the module will not be bundled.
            transformMixedEsModules: true,
          }),
          // If SWC emits @swc/helpers imports, warn when it's not installed.
          swcHelpersWarningPlugin({ cwd, pkg }),
        ]
  ).filter(isNotNull<Plugin>)

  // `externals` holds one entry per dependency plus one per sibling entry, and
  // rollup asks about every specifier in the graph — so this is scanned tens of
  // thousands of times. Precompute the exact-match set and the `<name>/` subpath
  // prefixes once instead of rebuilding a prefix string per candidate per call,
  // and memoize per specifier, since the same imports repeat across modules.
  const externalNames = new Set(externals)
  const externalPrefixes = externals.map((name) => name + '/')
  const externalCache = new Map<string, boolean>()

  function isExternal(id: string): boolean {
    if (externalNames.has(id)) return true
    for (let i = 0; i < externalPrefixes.length; i++) {
      if (id.startsWith(externalPrefixes[i])) return true
    }
    return false
  }

  return {
    input: mergedInputs,
    external(id: string) {
      let cached = externalCache.get(id)
      if (cached === undefined) {
        cached = isExternal(id)
        externalCache.set(id, cached)
      }
      return cached
    },
    plugins,
    treeshake: 'recommended',
    onwarn(warning, warn) {
      const code = warning.code || ''
      // Some may not have types, like CLI binary
      if (dts && code === 'EMPTY_BUNDLE') return
      if (disabledWarnings.has(code)) return
      // If the circular dependency warning is from node_modules, ignore it
      if (
        code === 'CIRCULAR_DEPENDENCY' &&
        /Circular dependency:(\s|\S)*node_modules/.test(warning.message)
      ) {
        return
      }
      if (code === 'MODULE_LEVEL_DIRECTIVE') {
        return
      }
      warn(warning)
    },
  }
}
