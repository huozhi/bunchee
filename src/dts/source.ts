import { parseSync } from '@swc/core'
import type { Module, ModuleItem } from '@swc/types'

/**
 * swc reports spans as byte positions in a source map that it shares across
 * every parse in the process, so the numbers are neither 0-based nor relative
 * to the file. A known statement is parsed in front of the code: its start is
 * where the code's own first byte sits, and everything else is measured from
 * it.
 */
const PREFIX = '0;\n'
const PREFIX_BYTES = 3

export type Span = { start: number; end: number }

export type ParsedSource = {
  body: ModuleItem[]
  /** A swc position, as a UTF-16 index into the code. */
  index(position: number): number
  /** The code a swc span covers. */
  slice(span: Span): string
}

export function parseSource(
  code: string,
  syntax: 'typescript' | 'ecmascript',
  fileName?: string,
): ParsedSource {
  let module: Module
  try {
    module = parseSync(
      PREFIX + code,
      syntax === 'typescript'
        ? // `dts` is accepted by the parser but missing from swc's types.
          ({ syntax: 'typescript', dts: true, target: 'esnext' } as {
            syntax: 'typescript'
          })
        : { syntax: 'ecmascript', target: 'esnext' },
    ) as Module
  } catch (error: any) {
    throw new Error(
      `Failed to parse declarations${fileName ? ` of ${fileName}` : ''}: ${
        error?.message ?? error
      }`,
    )
  }
  const [marker, ...body] = module.body
  const base = marker.span.start + PREFIX_BYTES
  const byteToIndex = createByteToIndex(code)
  const index = (position: number) => byteToIndex(position - base)
  return {
    body,
    index,
    slice: (span) => code.slice(index(span.start), index(span.end)),
  }
}

function createByteToIndex(code: string): (byte: number) => number {
  // Declarations are nearly always ASCII, where bytes and UTF-16 units agree.
  if (!/[^\x00-\x7f]/.test(code)) return (byte) => byte
  const table = new Uint32Array(Buffer.byteLength(code) + 1)
  let byte = 0
  for (let i = 0; i < code.length; i++) {
    const unit = code.charCodeAt(i)
    const isPair = unit >= 0xd800 && unit <= 0xdbff && i + 1 < code.length
    const size = unit < 0x80 ? 1 : unit < 0x800 ? 2 : isPair ? 4 : 3
    for (let k = 0; k < size; k++) table[byte + k] = i
    byte += size
    if (isPair) i++
  }
  table[byte] = code.length
  return (offset) => table[offset]
}
