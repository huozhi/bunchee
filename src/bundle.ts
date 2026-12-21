import type {
  BrowserslistConfig,
  BundleConfig,
  BundleJobOptions,
  Entries,
} from './types'
import fsp from 'fs/promises'
import fs from 'fs'
import { resolve } from 'path'
import {
  fileExists,
  getPackageMeta,
  getSourcePathFromExportPath,
  isBinExportPath,
  isTypescriptFile,
} from './utils'
import {
  getExportFileTypePath,
  parseExports,
  type ParsedExportsInfo,
} from './exports'
import type { BuildContext } from './types'
import {
  TypescriptOptions,
  resolveTsConfig,
  resolveTsConfigPath,
  writeDefaultTsconfig,
} from './typescript'
import { collectEntriesFromParsedExports } from './entries'
import { takeCssExports } from './css/exports'
import { dropsCssImports } from './css'
import { createMergedRollupJobs } from './rollup-job'
import type { RollupWatcher } from 'rollup'
import { logger } from './logger'
import { findMissingSources, formatMissingSources } from './lib/missing-sources'
import { endProfile, startProfile } from './lib/profile'
import { createBuildMode } from './build-modes'
import { createOutputCleaner } from './lib/output-cleaner'
import {
  createSuccessRunner,
  onWatchersSuccess,
  spawnCommand,
} from './lib/on-success'

function assignDefault(
  options: BundleConfig,
  name: keyof BundleConfig,
  defaultValue: any,
) {
  if (!(name in options) || options[name] == null) {
    options[name] = defaultValue
  }
}

function hasMultiEntryExport(parsedExportsInfo: ParsedExportsInfo): boolean {
  const exportKeys = [...parsedExportsInfo.keys()].filter(
    (key) => key !== './package.json' && !isBinExportPath(key),
  )

  return (
    exportKeys.length > 0 && exportKeys.every((name) => name.startsWith('.'))
  )
}

async function bundle(
  cliEntryPath: string,
  { cwd: _cwd, onSuccess, ...options }: BundleConfig = {},
): Promise<void> {
  const bundleStarted = startProfile()
  const mode = createBuildMode(options)
  const resolvedInput = mode.resolveInput(
    resolve(process.cwd(), _cwd || ''),
    cliEntryPath,
  )
  const cwd = resolvedInput.cwd
  cliEntryPath = resolvedInput.entry
  assignDefault(options, 'format', 'esm')
  assignDefault(options, 'minify', false)
  assignDefault(options, 'target', 'es2022')

  const packageStarted = startProfile()
  const pkg = await getPackageMeta(cwd)
  mode.validatePackage(pkg)
  const parsedExportsInfo = await parseExports(pkg, cwd)
  endProfile('bundle.package', packageStarted, {
    exports: parsedExportsInfo.size,
  })
  const isMultiEntries = hasMultiEntryExport(parsedExportsInfo)
  const hasBin = Boolean(pkg.bin)
  // Original input file path, client path might change later. Absolute, as
  // module ids are: the Node.js API can be given a relative path.
  const inputFile = cliEntryPath && resolve(cliEntryPath)
  const isFromCli = Boolean(cliEntryPath)

  const tsconfigStarted = startProfile()
  const tsConfigPath = resolveTsConfigPath(cwd, options.tsconfig)
  let tsConfig = resolveTsConfig(cwd, tsConfigPath)
  endProfile('bundle.tsconfig', tsconfigStarted, {
    found: Boolean(tsConfig?.tsConfigPath),
  })
  let hasTsConfig = Boolean(tsConfig?.tsConfigPath)

  const defaultTsOptions: TypescriptOptions = {
    tsConfigPath: tsConfig?.tsConfigPath,
    tsCompilerOptions: tsConfig?.tsCompilerOptions,
    declarationFiles: tsConfig?.declarationFiles,
  }

  // Handle single entry file
  if (!isMultiEntries) {
    // Use specified string file path if possible, then fallback to the default behavior entry picking logic
    // e.g. "exports": "./dist/index.js" -> use "./index.<ext>" as entry
    cliEntryPath =
      cliEntryPath ||
      (await getSourcePathFromExportPath(cwd, '.', 'default')) ||
      ''
  }

  // Handle CLI input
  let mainExportPath: string | undefined
  let typesEntryPath: string | undefined
  if (isFromCli) {
    // with -o option
    if (options.file) {
      mainExportPath = options.file
    }

    if (mainExportPath) {
      if (options.dts !== false) {
        typesEntryPath = getExportFileTypePath(mainExportPath)
      }

      // `-o` names the only output, so nothing else in package.json is built.
      parsedExportsInfo.clear()
      parsedExportsInfo.set('./index', [
        { path: mainExportPath, conditions: ['default'] },
        ...(typesEntryPath
          ? [{ path: typesEntryPath, conditions: ['types'] }]
          : []),
      ])
    }
  }

  const hasSpecifiedEntryFile = cliEntryPath
    ? fs.existsSync(cliEntryPath) && (await fsp.stat(cliEntryPath)).isFile()
    : false

  const hasNoEntry = !hasSpecifiedEntryFile && !isMultiEntries && !hasBin

  if (hasNoEntry) {
    if (cliEntryPath) {
      const err = new Error(`Entry file "${cliEntryPath}" does not exist`)
      err.name = 'NOT_EXISTED'
      return Promise.reject(err)
    } else {
      // Check if the project directory exists
      const hasProjectDir =
        cwd && fs.existsSync(cwd) && (await fsp.stat(cwd)).isDirectory()
      // Error if the project directory does not exist
      if (cwd && !hasProjectDir) {
        const err = new Error(`Project directory "${cwd}" does not exist`)
        err.name = 'NOT_EXISTED'
        return Promise.reject(err)
      }
    }
  }

  const declaredExports: ParsedExportsInfo = new Map(parsedExportsInfo)
  const { cssExports, missing: missingCss } = mainExportPath
    ? { cssExports: [], missing: [] }
    : takeCssExports(parsedExportsInfo, cwd)
  if (cssExports.length && dropsCssImports(pkg.sideEffects)) {
    logger.warn(
      '"sideEffects" in package.json lets bundlers drop imports of your CSS exports. Set it to ["**/*.css"], along with any other file that has side effects.',
    )
  }

  const entriesStarted = startProfile()
  const collectedEntries: Entries = mainExportPath
    ? // Private shared modules are not entries here either: they would be
      // written to the same file. They are bundled into it instead.
      {
        './index': {
          source: inputFile,
          name: '.',
          targets: parsedExportsInfo.get('./index')!,
        },
      }
    : await collectEntriesFromParsedExports(
        cwd,
        parsedExportsInfo,
        pkg,
        inputFile,
      )
  const entries = mode.selectEntries(collectedEntries, parsedExportsInfo)
  endProfile('bundle.entries', entriesStarted, {
    entries: Object.keys(entries).length,
  })

  // Collect and log missing entries for defined exports
  const missingEntries = [...parsedExportsInfo.keys()]
    .filter((key) => !entries[key] && key !== './package.json')
    .concat(missingCss)
  const missingSources = mainExportPath
    ? []
    : await findMissingSources({
        cwd,
        pkg,
        missing: new Map(
          missingEntries.map((key) => [key, declaredExports.get(key)!]),
        ),
        declared: [...declaredExports.keys()],
        builtSources: [
          ...Object.values(entries).map((entry) => entry.source),
          ...cssExports.map((item) => item.source),
        ],
        builtFiles: Object.values(entries).flatMap((entry) =>
          entry.targets.map((target) => target.path),
        ),
      })
  if (missingSources.length > 0) {
    logger.warn(formatMissingSources(missingSources))
  }

  const hasTypeScriptFiles = Object.values(entries).some((entry) =>
    isTypescriptFile(entry.source),
  )
  // If there's no tsconfig, create one.
  if (hasTypeScriptFiles && !hasTsConfig) {
    // Check if tsconfig.json exists in the project first.
    // If not, create one with default settings.
    // Otherwise, use the existing one.
    const defaultTsConfigPath = resolve(cwd, 'tsconfig.json')
    if (!fileExists(defaultTsConfigPath)) {
      await writeDefaultTsconfig(defaultTsConfigPath)
    }
    // Read like any other tsconfig, as the JS transform follows its options.
    const written = resolveTsConfig(cwd, defaultTsConfigPath)
    defaultTsOptions.tsConfigPath = defaultTsConfigPath
    defaultTsOptions.tsCompilerOptions = written?.tsCompilerOptions
    defaultTsOptions.declarationFiles = written?.declarationFiles
    hasTsConfig = true
  }

  let browserslistConfig: BrowserslistConfig | undefined
  if (options.runtime === 'browser') {
    browserslistConfig = pkg.browserslist
  }

  const outputState = mode.createOutputState(entries)

  const buildContext: BuildContext = {
    mode,
    cleanOutputDir: createOutputCleaner(cwd),
    entries,
    cssExports,
    hasMissingSources: missingSources.length > 0,
    pkg,
    cwd,
    tsOptions: defaultTsOptions,
    useTypeScript: hasTsConfig,
    browserslistConfig,
    pluginContext: {
      outputState,
      moduleDirectiveLayerMap: new Map(),
      undeclaredImports: new Set(),
    },
  }

  options._callbacks?.onBuildStart?.(buildContext)

  const generateTypes = hasTsConfig && options.dts !== false
  const rollupJobsOptions: BundleJobOptions = { isFromCli, generateTypes }

  const entryNames = Object.keys(entries)

  try {
    // Every build goes through a few shared rollup instances, one module graph
    // per group of entries, so shared code becomes a chunk instead of being
    // copied into each entry that uses it. Declarations come from one compiler
    // run in a process of its own, whatever the number of entries.
    const assetJobs = await createMergedRollupJobs(
      options,
      buildContext,
      rollupJobsOptions,
    )

    options._callbacks?.onBuildEnd?.(assetJobs)
    mode.finish(buildContext)

    if (onSuccess && options.watch) {
      // Nothing is built yet: run after the first build and every rebuild.
      onWatchersSuccess(
        assetJobs as RollupWatcher[],
        createSuccessRunner(onSuccess, cwd),
      )
    } else if (onSuccess) {
      // Finished building successfully
      if (typeof onSuccess === 'string') {
        const successProg = spawnCommand(onSuccess, cwd)
        successProg.on('exit', (code) => {
          if (code) {
            process.exitCode = code
          }
        })
      } else {
        await onSuccess()
      }
    }
    endProfile('bundle.total', bundleStarted, {
      entries: entryNames.length,
      generateTypes,
      jobs: assetJobs.length,
      status: 'success',
    })
  } catch (error) {
    endProfile('bundle.total', bundleStarted, {
      entries: entryNames.length,
      generateTypes,
      status: 'error',
    })
    options._callbacks?.onBuildError?.(error)
    return Promise.reject(error)
  }
}

export default bundle
