import { existsSync, readFileSync } from 'fs'
import { resolve } from 'path'
import { makeLegalIdentifier } from '@rollup/pluginutils'
import type { Plugin } from 'rollup'
import type { DeclarationEmitter } from './emit'
import {
  resolveDeclarationImport,
  resolvePackageTypes,
  type ResolveOptions,
} from './resolve'
import { declarationToJs, type Declaration, type DtsModule } from './to-js'
import { restoreDeclarations } from './restore'
import { createChunkSourcemap, type LineOrigin } from './sourcemap'

export { createDeclarationEmitter } from './emit'

const DECLARATION_FILE = /\.d\.[cm]?ts$/
const SOURCE_FILE = /\.([cm]?ts|tsx|[cm]?js|jsx|json)$/
/** A path with an extension that is not one of a module TypeScript reads. */
const NON_SOURCE_FILE = /\.(?![cm]?ts$|tsx$|[cm]?js$|jsx$|json$)[^./\\]+$/

/**
 * Bundles type declarations: every module is loaded as its emitted
 * declaration, turned into a JavaScript stand-in for rollup to bundle, and
 * restored to declarations chunk by chunk. See `to-js.ts`.
 */
export function dts({
  emitter,
  resolveOptions,
  respectExternal,
}: {
  emitter: DeclarationEmitter
  resolveOptions: ResolveOptions
  respectExternal?: boolean
}): Plugin {
  const modules = new Map<string, DtsModule>()
  const declarations = new Map<string, Declaration>()
  /** Module → the declaration map of the declaration it was loaded as. */
  const declarationMaps = new Map<string, string | undefined>()
  /** Chunk file name, as rendered → where its lines came from. */
  const chunkOrigins = new Map<string, LineOrigin[]>()
  let moduleCount = 0

  return {
    // `graphKind` in rollup-job tells declaration graphs apart by this name.
    name: 'dts',
    options(options) {
      return {
        ...options,
        treeshake: {
          moduleSideEffects: 'no-external',
          propertyReadSideEffects: true,
          unknownGlobalSideEffects: false,
        },
      }
    },
    outputOptions(options) {
      return {
        ...options,
        format: 'es',
        exports: 'named',
        compact: false,
        freeze: false,
        interop: 'esModule',
        // `assert` is what rollup 4 writes by default, and TypeScript 7 rejects it.
        importAttributesKey: 'with',
        generatedCode: Object.assign({}, options.generatedCode, {
          symbols: false,
        }),
        strict: false,
      }
    },
    async buildStart() {
      await emitter.ensure()
      // Rollup only watches the files it reads itself, and a module here is
      // read from the compiler's output. Every file of the program is watched
      // instead: a declaration can change with any of them, such as one whose
      // types it inlines without importing it. Added here rather than in
      // `load`, where each would become a transform dependency with a file
      // watcher of its own.
      for (const file of emitter.sourceFiles()) this.addWatchFile(file)
    },
    buildEnd() {
      // Sources added to the compilation during this build, see `include`.
      for (const file of emitter.sourceFiles()) this.addWatchFile(file)
    },
    watchChange() {
      emitter.invalidate()
    },
    resolveId(source, importer) {
      if (!importer || !modules.has(importer)) return null
      const resolved = resolveDeclarationImport(
        source,
        importer,
        resolveOptions,
      )
      if (resolved) return resolved
      // A relative import of a file that is not a module to TypeScript, such
      // as `./styles.css`, takes its types from an ambient `declare module`
      // pattern, which TypeScript matches without looking at the disk. It is
      // kept as written, attributes included, rather than handed to rollup,
      // which would load the file itself as a module.
      if (source.startsWith('.') && NON_SOURCE_FILE.test(source)) return false
      if (source.startsWith('.')) return null
      if (respectExternal) {
        const types = resolvePackageTypes(source, importer)
        if (types) return types
      }
      return { id: source, external: true }
    },
    async load(id) {
      if (!SOURCE_FILE.test(id)) return null
      let code: string
      let mapFile: string | undefined
      if (DECLARATION_FILE.test(id)) {
        code = readFileSync(id, 'utf-8')
        if (existsSync(id + '.map')) mapFile = id + '.map'
      } else if (id.endsWith('.json')) {
        code = jsonDeclaration(readFileSync(id, 'utf-8'))
      } else {
        let file = emitter.declarationFile(id)
        if (!file) {
          await emitter.include(id)
          file = emitter.declarationFile(id)
        }
        if (!file) {
          this.warn(`No type declaration was generated for ${id}`)
          code = 'export {};'
        } else {
          code = readFileSync(file, 'utf-8')
          mapFile = file + '.map'
        }
      }
      declarationMaps.set(id, mapFile)
      // A module loaded again in watch mode replaces its stand-ins. Markers
      // are numbered per load, so the stand-in's code always differs from the
      // one rollup cached and is never reused with markers dropped here.
      for (const marker of modules.get(id)?.declarations.keys() ?? []) {
        declarations.delete(marker)
      }
      const module = declarationToJs(
        code,
        String(moduleCount++),
        id,
        emitter.readsImportAttributes,
      )
      modules.set(id, module)
      for (const [marker, declaration] of module.declarations) {
        declarations.set(marker, declaration)
      }
      return { code: module.code, map: { mappings: '' } }
    },
    renderChunk(code, chunk, outputOptions) {
      const typeReferences: string[] = []
      for (const id of chunk.moduleIds) {
        typeReferences.push(...(modules.get(id)?.typeReferences ?? []))
      }
      const facade = chunk.facadeModuleId && modules.get(chunk.facadeModuleId)
      const restored = restoreDeclarations({
        code,
        declarations: (marker) => declarations.get(marker),
        typeReferences,
        exportEquals: Boolean(chunk.isEntry && facade && facade.exportEquals),
      })
      if (outputOptions.sourcemap) {
        chunkOrigins.set(chunk.fileName, restored.origins)
      }
      // The map written for the chunk is replaced in `generateBundle`, which
      // maps it to the sources rather than to the code rendered here.
      return { code: restored.code, map: { mappings: '' } }
    },
    generateBundle(outputOptions, bundle) {
      if (!outputOptions.sourcemap) return
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        const origins = chunkOrigins.get(output.preliminaryFileName)
        const mapAsset = bundle[output.fileName + '.map']
        if (!origins || mapAsset?.type !== 'asset') continue
        mapAsset.source = JSON.stringify(
          createChunkSourcemap({
            file: resolve(outputOptions.dir ?? '', output.fileName),
            origins,
            declarationMapOf: (module) => declarationMaps.get(module),
          }),
        )
      }
      chunkOrigins.clear()
    },
  }
}

/** What TypeScript gives a JSON module with `resolveJsonModule`. */
function jsonDeclaration(json: string): string {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    value = undefined
  }
  const lines = [
    `declare const _default: ${jsonType(value, '')};`,
    'export default _default;',
  ]
  // Each property that is a valid name can be imported by it, which is also
  // how the JavaScript of a JSON module is written.
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (key === '_default' || makeLegalIdentifier(key) !== key) continue
      lines.push(`export declare const ${key}: ${jsonType(item, '')};`)
    }
  }
  return lines.join('\n') + '\n'
}

function jsonType(value: unknown, indent: string): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    const types = [...new Set(value.map((item) => jsonType(item, indent)))]
    if (!types.length) return 'never[]'
    return types.length === 1 ? `${types[0]}[]` : `(${types.join(' | ')})[]`
  }
  if (typeof value === 'object') {
    const inner = indent + '    '
    const members = Object.entries(value as object).map(
      ([key, item]) =>
        `${inner}${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${jsonType(item, inner)};`,
    )
    return members.length ? `{\n${members.join('\n')}\n${indent}}` : '{}'
  }
  if (typeof value === 'string') return 'string'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  return 'any'
}
