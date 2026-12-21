import { existsSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { tokenize } from '@csstools/css-tokenizer'

/** Skipped over when looking for something else: comments and strings. */
const COMMENT = String.raw`\/\*[\s\S]*?(?:\*\/|$)`
const STRING = String.raw`"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'`
const URL = String.raw`url\(\s*(?:${STRING}|[^"'()\\\s]*)\s*\)`

const LEADING_COMMENTS = new RegExp(String.raw`(?:\s+|${COMMENT})+`, 'y')
const CHARSET = /@charset\s+"[^"]*"\s*;/iy
const LAYER_STATEMENT = /@layer\s+[^;{}]+;/iy
const IMPORT = new RegExp(
  String.raw`@import\s*(${URL}|${STRING})((?:${STRING}|${COMMENT}|[^;"'])*?)\s*(?:;|$)`,
  'iy',
)

/** Stands for the file at an absolute path, until its output name is known. */
const ASSET_MARK = '\0bunchee-asset:'
const ASSETS = new RegExp(`${ASSET_MARK}([^\0]+)\0`, 'g')

type Import = { specifier: string; conditions: string }

type Head = {
  /** `@layer a, b;` and `@import` rules, which come before any other rule. */
  rules: (Import | { layers: string })[]
  body: string
}

type Piece =
  | { type: 'body'; css: string; file?: string }
  | { type: 'layers' | 'import'; css: string }

export type CssBundleOptions = {
  /**
   * The file for an import that is not a path to one, or undefined to leave the
   * import in the output.
   */
  resolvePackage(specifier: string, importer: string): string | undefined
  /** Called for every file read, and every asset used. */
  onFile(file: string): void
  warn(message: string): void
  /** Leave relative `url()`s as written, for output that has no place for files. */
  keepUrls?: boolean
}

const isRemote = (url: string) => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)

const unquote = (text: string) =>
  text.replace(/^(["'])([\s\S]*)\1$/, '$2').trim()

function urlOf(token: string): string {
  const inner = /^url\(/i.test(token) ? token.slice(4, -1).trim() : token
  return unquote(inner)
}

function isFile(file: string) {
  return existsSync(file) && statSync(file).isFile()
}

/**
 * Splits off the rules an `@import` can be among. One after any other rule is
 * invalid, and stays in the body for browsers to ignore.
 */
export function parseHead(css: string): Head {
  const rules: Head['rules'] = []
  let comments = ''
  let index = css.charCodeAt(0) === 0xfeff ? 1 : 0
  const match = (pattern: RegExp) => {
    pattern.lastIndex = index
    const result = pattern.exec(css)
    if (result) index = pattern.lastIndex
    return result
  }
  for (;;) {
    const skipped = match(LEADING_COMMENTS)
    if (skipped) comments += skipped[0].trimStart()
    // Output is always UTF-8, which needs no declaration.
    if (match(CHARSET)) continue
    const layers = match(LAYER_STATEMENT)
    if (layers) {
      rules.push({ layers: layers[0] })
      continue
    }
    const imported = match(IMPORT)
    if (!imported) break
    rules.push({
      specifier: urlOf(imported[1]),
      conditions: imported[2].trim(),
    })
  }
  return { rules, body: comments + css.slice(index) }
}

/** `layer(a) supports(display: grid) print` → the at-rules it stands for. */
function wrapInConditions(css: string, conditions: string): string {
  let rest = conditions
  const wrappers: string[] = []
  const layer = /^layer(?:\(([^)]*)\))?(?![\w-])\s*/i.exec(rest)
  if (layer) {
    wrappers.push(layer[1] ? `@layer ${layer[1].trim()}` : '@layer')
    rest = rest.slice(layer[0].length)
  }
  if (/^supports\(/i.test(rest)) {
    let depth = 0
    let end = 'supports'.length
    do {
      if (rest[end] === '(') depth++
      else if (rest[end] === ')') depth--
      end++
    } while (depth > 0 && end < rest.length)
    const condition = rest.slice('supports('.length, end - 1).trim()
    // A bare declaration is allowed here, but not in `@supports`.
    const isDeclaration = /^[\w-]+\s*:/.test(condition)
    wrappers.push(`@supports ${isDeclaration ? `(${condition})` : condition}`)
    rest = rest.slice(end).trim()
  }
  if (rest) wrappers.push(`@media ${rest}`)
  return wrappers.reduceRight(
    (inner, wrapper) => `${wrapper} {\n${inner.trim()}\n}\n`,
    css,
  )
}

/** Points relative `url()`s at the files themselves, wherever the CSS ends up. */
function markAssets(css: string, file: string, options: CssBundleOptions) {
  const tokens = tokenize({ css })
  let output = ''
  for (let index = 0; index < tokens.length; index++) {
    const [type, text, , , data] = tokens[index]
    if (type === 'url-token') {
      output += markAsset(text, (data as { value: string }).value)
      continue
    }
    if (type === 'function-token' && text.toLowerCase() === 'url(') {
      // url( "file" ), with optional whitespace.
      let end = index + 1
      if (tokens[end]?.[0] === 'whitespace-token') end++
      const string = tokens[end++]
      if (tokens[end]?.[0] === 'whitespace-token') end++
      if (string?.[0] === 'string-token' && tokens[end]?.[1] === ')') {
        const written = tokens.slice(index, end + 1).map((token) => token[1])
        output += markAsset(written.join(''), string[4].value)
        index = end
        continue
      }
    }
    output += text
  }
  return output

  function markAsset(written: string, url: string): string {
    if (!url || /^[#/]/.test(url) || isRemote(url)) return written
    const [, name, suffix] = /^([^?#]*)(.*)$/s.exec(url)!
    const asset = path.resolve(path.dirname(file), name)
    if (!isFile(asset)) {
      options.warn(`"${url}" in ${file} does not exist, and is left as written`)
      return written
    }
    options.onFile(asset)
    return `url("${ASSET_MARK}${asset}\0${suffix}")`
  }
}

/**
 * Inlines the `@import`s of a CSS file, in the order browsers would apply them.
 * The rules themselves are left as written: no syntax is parsed that a newer
 * CSS feature, or a tool like Tailwind, could give another meaning.
 */
export function bundleCss(
  entry: string,
  options: CssBundleOptions,
  source = readFileSync(entry, 'utf-8'),
): string {
  function collect(file: string, parents: string[], css: string): Piece[] {
    options.onFile(file)
    const { rules, body } = parseHead(css)
    const pieces: Piece[] = []
    for (const rule of rules) {
      if ('layers' in rule) {
        pieces.push({ type: 'layers', css: rule.layers })
        continue
      }
      const { specifier, conditions } = rule
      const imported = resolveImport(specifier, file)
      if (!imported) {
        const suffix = conditions && ` ${conditions}`
        pieces.push({ type: 'import', css: `@import "${specifier}"${suffix};` })
        continue
      }
      // An import cycle ends where it started, as in browsers.
      if (imported === file || parents.includes(imported)) continue
      const children = collect(
        imported,
        [...parents, file],
        readFileSync(imported, 'utf-8'),
      )
      if (!conditions) {
        pieces.push(...children)
        continue
      }
      // `@import` is not allowed inside the block the conditions turn into.
      if (children.some((piece) => piece.type === 'import')) {
        throw new Error(
          `"${specifier}" is imported with "${conditions}" in ${file}, and has an @import that stays in the output. Import that one from the entry instead.`,
        )
      }
      pieces.push({
        type: 'body',
        css: wrapInConditions(join(children), conditions),
      })
    }
    pieces.push({
      type: 'body',
      css: options.keepUrls ? body : markAssets(body, file, options),
      file,
    })
    return pieces
  }

  function resolveImport(specifier: string, importer: string) {
    if (isRemote(specifier) || specifier.startsWith('/')) return undefined
    const file = path.resolve(path.dirname(importer), specifier)
    if (isFile(file)) return file
    if (specifier.startsWith('.')) {
      throw new Error(`Could not resolve "${specifier}" from ${importer}`)
    }
    return options.resolvePackage(specifier, importer)
  }

  const pieces = collect(entry, [], source)
  // Imports are only valid before other rules. Layer statements ahead of one
  // stay ahead of it, as they set the order of the layers.
  const lastImport = pieces.map((piece) => piece.type).lastIndexOf('import')
  const isHoisted = (piece: Piece, index: number) =>
    piece.type !== 'body' && index <= lastImport
  return join([
    ...pieces.filter(isHoisted),
    ...pieces.filter((piece, index) => !isHoisted(piece, index)),
  ])
}

/** A file imported more than once applies where it is imported last. */
function join(pieces: Piece[]): string {
  const last = new Map<string, Piece>()
  for (const piece of pieces) {
    if (piece.type === 'body' && piece.file) last.set(piece.file, piece)
  }
  return pieces
    .filter(
      (piece) =>
        piece.type !== 'body' || !piece.file || last.get(piece.file) === piece,
    )
    .map((piece) => piece.css.trim())
    .filter(Boolean)
    .map((css) => css + '\n')
    .join('')
}

/** Replaces the assets of bundled CSS with what `rename` gives for each path. */
export function replaceAssets(css: string, rename: (file: string) => string) {
  return css.replace(ASSETS, (_, file: string) => rename(file))
}
