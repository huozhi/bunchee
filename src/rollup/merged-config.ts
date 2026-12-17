import { dirname, relative, resolve } from 'path'
import type { OutputOptions } from 'rollup'
import type {
  BuildContext,
  BundleConfig,
  MergedRollupConfig,
  ParsedExportCondition,
  bundleEntryOptions,
} from '../types'
import type { ExportOutput } from '../exports'
import { buildInputConfig } from './input'
import { buildOutputConfigs } from './output'
import { buildSourceToBundleMap, getAliasFormat } from '../plugins/alias-plugin'
import { getEntryBundleOutputs } from '../build-config'
import { isESModulePackage, normalizePath } from '../utils'
import { logger } from '../logger'
import { commonRootDir } from '../lib/common-root'

type GroupItem = {
  exportPath: string
  exportCondition: ParsedExportCondition
  output: ExportOutput
}

type Group = {
  /** Debug label; also the map key that collects the group. */
  key: string
  /**
   * The parts of the key that describe the *input* graph rather than how it is
   * written: the inlined env, the condition imports resolve through, and which
   * occurrence of that shape this is. Groups agreeing here are candidates for
   * sharing one graph.
   */
  graphKey: string
  items: GroupItem[]
  /** Absolute output file -> the source that claimed it. */
  claimed: Map<string, string>
  /** Source -> the absolute output file it claimed in this group. */
  claimedBySource: Map<string, string>
}

/** `.` -> `index`, `./a` -> `a`, `./foo/bar` -> `foo/bar` */
function toInputName(exportPath: string): string {
  return exportPath === '.' ? 'index' : exportPath.replace(/^\.\//, '')
}

function outputExtension(file: string): string {
  const match = /\.d\.(m|c)?ts$|\.(m|c)?js$/.exec(file)
  return match ? match[0] : ''
}

/**
 * One rollup config per group of entries that can share a module graph.
 *
 * Entries group by everything that changes the *input* graph — the inlined env
 * values — plus the output format and extension, which decide the shape of the
 * generate step. Within a group entries differ only by which file they land
 * in, and `entryFileNames` resolves that per chunk.
 *
 * The `occurrence` part of the key keeps an entry that emits two files of the
 * same format and extension in two different groups: one input name cannot map
 * to two output paths.
 */
export async function buildMergedConfigs(
  bundleConfig: BundleConfig,
  buildContext: BuildContext,
  bundleEntryOptions: bundleEntryOptions,
): Promise<MergedRollupConfig[]> {
  const { entries } = buildContext
  const { dts } = bundleEntryOptions
  const groups = new Map<string, Group>()
  for (const [exportPath, exportCondition] of Object.entries(entries)) {
    const outputs = await getEntryBundleOutputs(
      bundleConfig,
      exportCondition,
      buildContext,
      bundleEntryOptions,
    )
    const seen = new Map<string, number>()
    for (const output of outputs) {
      const graphShape = buildContext.mode.graphShape(
        bundleConfig.env || [],
        exportCondition,
        output.target,
      )
      const shape = [
        dts ? 'dts' : 'js',
        output.format,
        outputExtension(output.file),
        ...graphShape,
      ].join('|')
      const occurrence = seen.get(shape) ?? 0
      seen.set(shape, occurrence + 1)

      // Two entries can resolve to the same output file — `./a` picking up the
      // `workerd` condition and `./a.workerd` both land on `a.workerd.js`.
      // Built one at a time they overwrite each other; in one graph they are
      // two inputs, and rollup would keep both by numbering the second.
      const file = resolve(buildContext.cwd, output.file)
      let group: Group | undefined
      for (let attempt = occurrence; ; attempt++) {
        const key = attempt === 0 ? shape : `${shape}|#${attempt}`
        const candidate = groups.get(key) ?? {
          key,
          graphKey: JSON.stringify([...graphShape, attempt]),
          items: [],
          claimed: new Map(),
          claimedBySource: new Map(),
        }
        groups.set(key, candidate)
        // A mode that names files per module (unbundle) cannot let one source
        // be the facade of two different files in the same graph.
        const sourceFile = candidate.claimedBySource.get(exportCondition.source)
        if (
          buildContext.mode.oneOutputPerSource &&
          sourceFile !== undefined &&
          sourceFile !== file
        )
          continue
        const claimedBy = candidate.claimed.get(file)
        if (claimedBy === exportCondition.source) {
          // The same source writing the same file: nothing to add.
          group = undefined
          break
        }
        if (claimedBy == null) {
          group = candidate
          break
        }
        // A different source wants this file. Keep them in separate graphs so
        // the later one still overwrites, exactly as it does today.
      }
      if (!group) continue
      group.claimed.set(file, exportCondition.source)
      group.claimedBySource.set(exportCondition.source, file)
      group.items.push({ exportPath, exportCondition, output })
    }
  }

  if (process.env.DEBUG) {
    for (const { key, items } of groups.values()) {
      logger.log(`Merged group "${key}": ${items.length} entries`)
    }
  }

  const configs: MergedRollupConfig[] = []
  for (const graph of coalesceGroups([...groups.values()], buildContext, dts)) {
    configs.push(
      await buildMergedConfig(graph, bundleConfig, buildContext, dts),
    )
  }
  return configs
}

/** The input name -> source pairs a group builds, in a comparable form. */
function inputSignature(group: Group): string {
  return JSON.stringify(
    group.items
      .map((item) => [
        toInputName(item.exportPath),
        item.exportCondition.source,
      ])
      .sort(),
  )
}

/**
 * Groups that differ only in what they are written as, collapsed into one graph.
 *
 * A package that publishes both `import` and `require` describes the same
 * entries twice, and the two only diverge once rollup starts generating: the
 * modules parsed, transformed and tree-shaken to get there are the same work.
 * Built as separate groups that work is done once per format.
 *
 * Two groups can share a graph when they take the same inputs and the alias
 * plugin would rewrite them the same way. The second condition is what keeps
 * this honest: which sibling bundle an import of an entry outside the graph
 * resolves to is chosen per format, so groups whose maps disagree still get a
 * graph each.
 */
function coalesceGroups(
  groups: Group[],
  buildContext: BuildContext,
  dts: boolean,
): Group[][] {
  const { entries, pkg } = buildContext
  const isESMPkg = isESModulePackage(pkg.type)

  const aliasSignature = (group: Group): string => {
    const [representative] = group.items
    const owned = new Set(
      group.items.map((item) => item.exportCondition.source),
    )
    const map = buildSourceToBundleMap({
      entries,
      // The format the plugin will actually be given, which for declarations is
      // decided by the extension rather than by the rollup output format.
      format: getAliasFormat({
        dts,
        file: representative.output.file,
        format: representative.output.format,
        isESMPkg,
      }),
      isESMPkg,
      exportCondition: {
        ...representative.exportCondition,
        targets: [representative.output.target],
      },
      dts,
    })
    // An input of this graph is emitted by rollup as a chunk, so its entry in
    // the map is never read. Only the sources this graph does not own get
    // rewritten, and only those have to agree between the two outputs.
    return JSON.stringify(
      [...map].filter(([source]) => !owned.has(source)).sort(),
    )
  }

  const graphs = new Map<string, Group[]>()
  for (const group of groups) {
    const key = JSON.stringify([
      group.graphKey,
      inputSignature(group),
      aliasSignature(group),
    ])
    const existing = graphs.get(key)
    if (existing) existing.push(group)
    else graphs.set(key, [group])
  }

  if (process.env.DEBUG) {
    for (const members of graphs.values()) {
      if (members.length > 1) {
        logger.log(
          `Sharing one graph across ${members.length} outputs: ` +
            members.map((member) => member.key).join(' + '),
        )
      }
    }
  }
  return [...graphs.values()]
}

async function buildMergedConfig(
  /**
   * The groups sharing this graph — one per output. They take the same inputs,
   * so only where each entry lands differs between them.
   */
  graph: Group[],
  bundleConfig: BundleConfig,
  buildContext: BuildContext,
  dts: boolean,
): Promise<MergedRollupConfig> {
  const { cwd } = buildContext
  const [primary] = graph

  const input: Record<string, string> = {}
  for (const item of primary.items) {
    input[toInputName(item.exportPath)] = item.exportCondition.source
  }

  // The first entry of the first group stands in for the graph when building the
  // options shared across it: format, sourcemap, interop, chunk naming.
  const [representative] = primary.items
  const representativeCondition: ParsedExportCondition = {
    ...representative.exportCondition,
    targets: [representative.output.target],
  }
  const representativeBundleConfig: BundleConfig = {
    ...bundleConfig,
    file: representative.output.file,
    format: representative.output.format,
  }

  const { input: _entryInput, ...inputOptions } = await buildInputConfig(
    representative.exportCondition.source,
    representativeBundleConfig,
    representativeCondition,
    buildContext,
    dts,
    input,
  )

  const output: OutputOptions[] = []
  for (const group of graph) {
    const [groupRepresentative] = group.items
    /** input name -> absolute output file */
    const outputFiles = new Map<string, string>()
    /**
     * Same, keyed by source. Rollup sanitises an input name before it reaches
     * `chunk.name` — a bin entry's `$binary` arrives as `_binary` — so the
     * source behind the chunk is the reliable way back to its output path.
     */
    const outputFilesBySource = new Map<string, string>()
    for (const item of group.items) {
      const file = resolve(cwd, item.output.file)
      outputFiles.set(toInputName(item.exportPath), file)
      outputFilesBySource.set(item.exportCondition.source, file)
    }

    const groupBundleConfig: BundleConfig = {
      ...bundleConfig,
      file: groupRepresentative.output.file,
      format: groupRepresentative.output.format,
    }
    const outputOptions = await buildOutputConfigs(
      groupBundleConfig,
      {
        ...groupRepresentative.exportCondition,
        targets: [groupRepresentative.output.target],
      },
      buildContext,
      dts,
    )

    const dir = commonRootDir([...outputFiles.values()].map((f) => dirname(f)))
    output.push(
      buildContext.mode.configureOutput(
        {
          ...outputOptions,
          dir,
          // Each entry keeps the exact path its export condition declares, which
          // a single `output.file` would give it.
          entryFileNames(chunk) {
            const file =
              (chunk.facadeModuleId &&
                outputFilesBySource.get(chunk.facadeModuleId)) ||
              outputFiles.get(chunk.name)
            if (!file) {
              throw new Error(
                `bunchee: no output file mapped for merged entry "${chunk.name}"`,
              )
            }
            return normalizePath(relative(dir, file))
          },
        },
        primary.items.map((item) => item.exportCondition.source),
        outputFilesBySource,
        groupRepresentative.output.target,
      ),
    )
  }

  return { ...inputOptions, input, output }
}
