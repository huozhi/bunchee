import { parseSource } from './source'
import { KEEP_CALLEE, MARKER_PREFIX, type Declaration } from './to-js'
import type { LineOrigin } from './sourcemap'

/**
 * Swaps each stand-in in a rendered chunk back for the declarations it marks.
 * The stand-in's rendered name is what rollup chose for the binding, and the
 * rendered elements of its array are what each reference became, so both are
 * written into the declaration text where the originals were.
 */
export function restoreDeclarations({
  code,
  declarations,
  typeReferences,
  exportEquals,
}: {
  code: string
  declarations: (marker: string) => Declaration | undefined
  typeReferences: Iterable<string>
  /** Write the default export as `export =`: the module was written so. */
  exportEquals: boolean
}): { code: string; origins: LineOrigin[] } {
  const source = parseSource(code, 'ecmascript')
  const parts: string[] = []
  const origins: LineOrigin[] = []
  let line = 0
  let copied = 0
  const typeOnlyNames = new Set<string>()

  const emit = (text: string) => {
    parts.push(text)
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1))
      line++
  }
  /** Writes `text` in place of the code from `start` to `end`. */
  const replace = (start: number, end: number, text: string) => {
    emit(code.slice(copied, start))
    copied = end
    emit(text)
  }
  const restore = (
    start: number,
    end: number,
    declaration: Declaration,
    name: string,
    refs: string[],
  ) => {
    emit(code.slice(copied, start))
    copied = end
    declaration.pieces.forEach((piece, i) => {
      if (i > 0) emit('\n')
      const text = renderPiece(piece, name, refs)
      const lines = text.split('\n').length
      for (let k = 0; k < lines; k++) {
        origins.push({
          line: line + k,
          module: declaration.module,
          sourceLine: piece.line + k,
        })
      }
      emit(text)
    })
  }

  const references = [...new Set(typeReferences)]
  if (references.length) {
    emit(references.map((ref) => `/// <reference types="${ref}" />\n`).join(''))
  }

  const readArray = (elements: any[]) => {
    const [first, ...rest] = elements
    const marker = first?.expression
    if (
      marker?.type !== 'StringLiteral' ||
      !marker.value.startsWith(MARKER_PREFIX)
    )
      return
    const declaration = declarations(marker.value)
    if (!declaration) {
      throw new Error(`Unknown declaration ${marker.value} in rendered chunk`)
    }
    return {
      declaration,
      refs: rest.map((element) => source.slice(element.expression.span)),
    }
  }

  for (const item of source.body as any[]) {
    const node = item.type === 'ExportDeclaration' ? item.declaration : item
    const start = source.index(item.span.start)
    const end = source.index(item.span.end)

    if (node.type === 'FunctionDeclaration') {
      const statement = node.body?.stmts?.[0]
      const found =
        statement?.type === 'ReturnStatement' &&
        statement.argument?.type === 'ArrayExpression' &&
        readArray(statement.argument.elements)
      if (!found) continue
      const name = node.identifier.value
      if (found.declaration.typeOnly) typeOnlyNames.add(name)
      restore(start, end, found.declaration, name, found.refs)
      // Rollup writes `export` on the stand-in itself at times; one `export`
      // keyword cannot cover a declaration made of several statements.
      if (item !== node) emit(`\nexport { ${name} };`)
      continue
    }

    if (
      node.type === 'ExpressionStatement' &&
      node.expression.type === 'CallExpression' &&
      node.expression.callee.type === 'Identifier' &&
      node.expression.callee.value === KEEP_CALLEE
    ) {
      const statement =
        node.expression.arguments[0]?.expression?.body?.stmts?.[0]
      const found =
        statement?.type === 'ReturnStatement' &&
        statement.argument?.type === 'ArrayExpression' &&
        readArray(statement.argument.elements)
      if (found) restore(start, end, found.declaration, '', found.refs)
      continue
    }

    if (node.type === 'VariableDeclaration') {
      const namespace = namespaceObject(node, source)
      if (namespace) replace(start, end, namespace)
      continue
    }

    // Rollup names another chunk by its file, `./shared.d.ts`, where a
    // declaration has to import the module the declaration is for.
    if (
      (node.type === 'ImportDeclaration' ||
        node.type === 'ExportNamedDeclaration' ||
        node.type === 'ExportAllDeclaration') &&
      node.source
    ) {
      const specifier: string = node.source.value
      const runtime = specifier.replace(
        /\.d\.([cm]?)ts$/,
        (_, kind: string) => `.${kind}js`,
      )
      if (runtime !== specifier && specifier.startsWith('.')) {
        const quote = node.source.raw[0]
        replace(
          source.index(node.source.span.start),
          source.index(node.source.span.end),
          quote + runtime + quote,
        )
      }
      continue
    }

    if (node.type === 'ExportNamedDeclaration') {
      const specifiers: { local: string; text: string }[] = node.specifiers.map(
        (specifier: any) => ({
          local: specifier.orig.value,
          text: source.slice(specifier.span),
        }),
      )
      if (
        exportEquals &&
        specifiers.length === 1 &&
        node.specifiers[0].exported?.value === 'default'
      ) {
        replace(start, end, `export = ${specifiers[0].local};`)
        continue
      }
      // Types are exported as types, as TypeScript itself writes them.
      const types = specifiers.filter((s) => typeOnlyNames.has(s.local))
      if (types.length) {
        const values = specifiers.filter((s) => !typeOnlyNames.has(s.local))
        const statements: string[] = []
        if (values.length)
          statements.push(`export { ${values.map((s) => s.text).join(', ')} };`)
        statements.push(
          `export type { ${types.map((s) => s.text).join(', ')} };`,
        )
        replace(start, end, statements.join('\n'))
      }
    }
  }
  emit(code.slice(copied))

  let output = parts.join('')
  // Without an import or export the file would declare globals, and
  // `declare global` is only allowed in a module.
  const isModule = source.body.some((item) =>
    /^(Import|Export)/.test(item.type),
  )
  if (!isModule) output += (output.trim() ? '\n' : '') + 'export { };\n'
  return { code: output, origins }
}

function renderPiece(
  piece: Declaration['pieces'][number],
  name: string,
  refs: string[],
) {
  let text = piece.text
  // From the end, so the positions of earlier edits stay valid.
  const edits = [...piece.edits].sort((a, b) => b.start - a.start)
  for (const edit of edits) {
    const value = edit.kind === 'name' ? name : refs[edit.index]
    text = text.slice(0, edit.start) + value + text.slice(edit.end)
  }
  return text
}

/**
 * Rollup turns a namespace import that is used as a value — `export { ns }`,
 * `typeof ns` — into an object of the module's exports. A declaration file
 * says the same with a namespace that re-exports them.
 */
function namespaceObject(node: any, source: ReturnType<typeof parseSource>) {
  if (node.declarations.length !== 1) return
  const [declarator] = node.declarations
  let init = declarator.init
  // `Object.freeze({ ... })`, when the output freezes namespaces.
  if (init?.type === 'CallExpression' && init.arguments.length === 1) {
    init = init.arguments[0].expression
  }
  if (init?.type !== 'ObjectExpression') return
  const [first, ...properties] = init.properties
  if (
    first?.type !== 'KeyValueProperty' ||
    first.key.value !== '__proto__' ||
    first.value.type !== 'NullLiteral'
  )
    return
  const specifiers: string[] = []
  const aliases: string[] = []
  for (const property of properties) {
    const key =
      property.key.type === 'Identifier' ? property.key.value : property.key.raw
    const value =
      property.type === 'KeyValueProperty'
        ? property.value
        : property.type === 'GetterProperty'
          ? property.body?.stmts?.[0]?.argument
          : undefined
    if (value?.type !== 'Identifier') {
      // A member of an external namespace, `ext.Foo`: an alias can name it.
      if (value)
        aliases.push(`  export import ${key} = ${source.slice(value.span)};`)
      continue
    }
    specifiers.push(value.value === key ? key : `${value.value} as ${key}`)
  }
  const name = declarator.id.value
  const lines = [...aliases]
  if (specifiers.length) lines.unshift(`  export { ${specifiers.join(', ')} };`)
  return `declare namespace ${name} {\n${lines.join('\n')}\n}`
}
