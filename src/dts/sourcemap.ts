import { readFileSync } from 'fs'
import { dirname, relative, resolve } from 'path'

/**
 * Source maps for bundled declarations, so "Go to Definition" in a consumer's
 * editor lands in the package's original `.ts` source rather than in a
 * `.d.ts` file.
 *
 * The chunk is mapped line by line: each declaration was copied from a known
 * line of its module's emitted `.d.ts`, and TypeScript's own declaration map
 * (`declarationMap`) says where that line came from in the source.
 */

/** One line of a chunk that came from a declaration file. */
export type LineOrigin = {
  /** 0-based line in the chunk. */
  line: number
  /** The module the line came from. */
  module: string
  /** 0-based line in that module's declaration file. */
  sourceLine: number
}

type Position = { source: string; line: number; column: number }

type DecodedMap = {
  sources: string[]
  /** Per generated line, the first segment: [source, line, column]. */
  lines: ([number, number, number] | undefined)[]
}

export function createChunkSourcemap({
  file,
  origins,
  declarationMapOf,
}: {
  /** Absolute path of the chunk. */
  file: string
  origins: LineOrigin[]
  /** The map file of a module's declaration, if it has one. */
  declarationMapOf: (module: string) => string | undefined
}) {
  const decoded = new Map<string, DecodedMap | undefined>()
  const lookup = (module: string, line: number): Position => {
    const mapFile = declarationMapOf(module)
    if (mapFile) {
      if (!decoded.has(mapFile)) decoded.set(mapFile, readMap(mapFile))
      const map = decoded.get(mapFile)
      const segment = map?.lines[line]
      if (map && segment) {
        return {
          source: map.sources[segment[0]],
          line: segment[1],
          column: segment[2],
        }
      }
    }
    // A hand-written declaration file is its own source.
    return { source: module, line, column: 0 }
  }

  const dir = dirname(file)
  const sources: string[] = []
  const sourceIndex = new Map<string, number>()
  const byLine = new Map<number, Position>()
  for (const origin of origins) {
    byLine.set(origin.line, lookup(origin.module, origin.sourceLine))
  }

  let mappings = ''
  let previous = { source: 0, line: 0, column: 0 }
  const lastLine = Math.max(-1, ...byLine.keys())
  for (let line = 0; line <= lastLine; line++) {
    if (line > 0) mappings += ';'
    const position = byLine.get(line)
    if (!position) continue
    let index = sourceIndex.get(position.source)
    if (index === undefined) {
      index = sources.length
      sources.push(position.source)
      sourceIndex.set(position.source, index)
    }
    mappings +=
      encode(0) +
      encode(index - previous.source) +
      encode(position.line - previous.line) +
      encode(position.column - previous.column)
    previous = { source: index, line: position.line, column: position.column }
  }

  return {
    version: 3,
    file: file.slice(dir.length + 1),
    sources: sources.map((source) =>
      relative(dir, source).split('\\').join('/'),
    ),
    names: [],
    mappings,
  }
}

function readMap(file: string): DecodedMap | undefined {
  let raw: any
  try {
    raw = JSON.parse(readFileSync(file, 'utf-8'))
  } catch {
    return undefined
  }
  const base = resolve(dirname(file), raw.sourceRoot || '')
  const lines: DecodedMap['lines'] = []
  let source = 0
  let line = 0
  let column = 0
  ;(raw.mappings as string).split(';').forEach((group, generatedLine) => {
    for (const segment of group.split(',')) {
      if (!segment) continue
      const fields = decode(segment)
      if (fields.length < 4) continue
      source += fields[1]
      line += fields[2]
      column += fields[3]
      lines[generatedLine] ??= [source, line, column]
    }
  })
  return {
    sources: (raw.sources as string[]).map((s) => resolve(base, s)),
    lines,
  }
}

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64_VALUES = new Map([...BASE64].map((c, i) => [c, i]))

function encode(value: number): string {
  let vlq = value < 0 ? (-value << 1) | 1 : value << 1
  let out = ''
  do {
    let digit = vlq & 31
    vlq >>>= 5
    if (vlq > 0) digit |= 32
    out += BASE64[digit]
  } while (vlq > 0)
  return out
}

function decode(segment: string): number[] {
  const values: number[] = []
  let value = 0
  let shift = 0
  for (const char of segment) {
    const digit = BASE64_VALUES.get(char)!
    value += (digit & 31) << shift
    if (digit & 32) {
      shift += 5
    } else {
      values.push(value & 1 ? -(value >>> 1) : value >>> 1)
      value = 0
      shift = 0
    }
  }
  return values
}
