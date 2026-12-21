import { readFileSync } from 'fs'
import path from 'path'
import pc from 'picocolors'

type BuildError = Error & {
  code?: string
  id?: string
  /** The missing name of a MISSING_EXPORT. */
  binding?: string
  /** The module without the export, or the specifier that did not resolve. */
  exporter?: string
  frame?: string
  loc?: { file?: string; line: number; column: number }
}

/** Errors that mean the code building is broken, not the code being built. */
const CRASH = /^(Type|Reference|Range)Error\b/

/**
 * What the CLI prints for an error: the message, where it is and the code
 * there. The stack is bunchee's and rollup's own, so it is only printed for a
 * crash, or with DEBUG set.
 */
export function formatError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const { stack } = error
  if (stack && (process.env.DEBUG || CRASH.test(stack))) return stack

  const err = error as BuildError
  // The location is printed below instead.
  const summary = err.loc
    ? err.message.replace(/^(\[plugin [^\]]+\] )?.*? \(\d+:\d+\): /, '$1')
    : err.message
  const message = summary
    // swc ends its syntax errors with this.
    .replace(/\s*Caused by:\s*Syntax Error\s*$/, '')
    .trim()

  // Bunchee's own error names can be searched for.
  const code = err.name.startsWith('BUNCHEE_') ? ` [${err.name}]` : ''

  return [message + code, codeAt(err), hintFor(err)]
    .filter(Boolean)
    .join('\n\n')
}

function codeAt(err: BuildError): string | undefined {
  const file = err.loc?.file ?? err.id
  if (err.loc && err.frame && file && isSourceFrame(file, err)) {
    return withLocation(file, err.loc.line, err.loc.column, err.frame)
  }
  const needle =
    err.code === 'MISSING_EXPORT'
      ? err.binding
      : err.code === 'UNRESOLVED_IMPORT'
        ? err.exporter
        : undefined
  const lines = file && needle ? readLines(file) : undefined
  if (!file || !needle || !lines) {
    return err.loc && file ? pc.cyan(displayPath(file)) : undefined
  }

  const pattern = new RegExp(
    `(?<![\\w$])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`,
  )
  const index = lines.findIndex((line) => pattern.test(line))
  if (index === -1) return pc.cyan(displayPath(file))
  const column = lines[index].search(pattern)
  return withLocation(
    file,
    index + 1,
    column,
    createFrame(lines, index, column),
  )
}

/**
 * Whether the frame shows the file as written. Declarations are bundled as
 * JavaScript stand-ins, and an error there comes with a frame of those.
 */
function isSourceFrame(file: string, { loc, frame }: BuildError): boolean {
  const source = readLines(file)?.[loc!.line - 1]
  const shown = frame!.match(new RegExp(`^\\s*${loc!.line}: (.*)$`, 'm'))?.[1]
  if (source === undefined || shown === undefined) return false
  const normalize = (line: string) => line.replace(/\s+/g, ' ').trim()
  // Rollup cuts long lines short, ending them with an ellipsis.
  return normalize(source).startsWith(normalize(shown.replace(/…$/, '')))
}

function readLines(file: string): string[] | undefined {
  try {
    return readFileSync(file, 'utf-8').split(/\r?\n/)
  } catch {
    return undefined
  }
}

/** Laid out like the frames rollup makes. */
function createFrame(lines: string[], index: number, column: number): string {
  const start = Math.max(0, index - 2)
  const end = Math.min(lines.length, index + 3)
  const width = String(end).length
  const frame: string[] = []
  for (let i = start; i < end; i++) {
    const prefix = `${String(i + 1).padStart(width)}: `
    frame.push(prefix + lines[i])
    if (i === index) {
      const indent = lines[i].slice(0, column).replace(/[^\t]/g, ' ')
      frame.push(' '.repeat(prefix.length) + indent + '^')
    }
  }
  return frame.join('\n').trimEnd()
}

function withLocation(
  file: string,
  line: number,
  column: number,
  frame: string,
) {
  return `${pc.cyan(`${displayPath(file)}:${line}:${column + 1}`)}\n${frame}`
}

/** Relative to where the command runs, so a terminal can open it. */
function displayPath(file: string) {
  return path.relative(process.cwd(), file) || file
}

function hintFor(err: BuildError): string | undefined {
  if (err.code === 'MISSING_EXPORT' && err.exporter?.endsWith('.css')) {
    return 'CSS files have no exports, and CSS modules are not supported. Import the file without a name to apply its styles.'
  }
  return undefined
}
