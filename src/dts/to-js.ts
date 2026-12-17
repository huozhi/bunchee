import { parseSource } from './source'

/**
 * Declarations are bundled by handing rollup a JavaScript stand-in for every
 * `.d.ts` module: rollup then does what it already does well — follow imports,
 * tree-shake, split chunks, deconflict names — and the stand-ins are swapped
 * back for the declarations they mark once the chunk is rendered.
 *
 * Every top-level binding of a declaration file becomes one function:
 *
 *   function Foo() { return ["<marker>", Bar, ns.Baz] }
 *
 * The string is the key to the declaration's text; the rest are the names the
 * declaration refers to, as expressions. Rollup keeps the function when `Foo`
 * is used, keeps what its return value reads, and renames all of them as it
 * sees fit — and the rendered array says exactly what each reference became.
 *
 * Statements with no binding of their own that must survive anyway, such as
 * `declare module 'x' {}` or `declare global {}`, become a call to an unknown
 * function, which rollup treats as a side effect.
 */

export const MARKER_PREFIX = '__dts__:'
export const KEEP_CALLEE = '__dts_keep__'

/** A replacement inside a piece's text. */
type Edit =
  | { start: number; end: number; kind: 'name' }
  | { start: number; end: number; kind: 'ref'; index: number }

/** One declaration statement's text, with the spots that rollup may rename. */
export type Piece = {
  text: string
  edits: Edit[]
  /** The 0-based line of the declaration file the text starts on. */
  line: number
}

/** All the declarations behind one stand-in. */
export type Declaration = {
  pieces: Piece[]
  /** The module the declarations come from. */
  module: string
  /** Only interfaces and type aliases: nothing a value could refer to. */
  typeOnly: boolean
}

export type DtsModule = {
  /** The stand-in module rollup bundles. */
  code: string
  /** Marker → declaration, for this module's stand-ins. */
  declarations: Map<string, Declaration>
  /** `/// <reference types="..." />` targets. */
  typeReferences: string[]
  /** The binding named by `export =`, if the module has one. */
  exportEquals?: string
}

type Group = {
  marker: string
  declaration: Declaration
  refs: string[]
  /**
   * Names the declarations bind inside themselves: type parameters, `infer`,
   * mapped type keys, namespace members. A reference from inside to a binding
   * of another module must not be written as one of these names, or the inner
   * name would capture it. The stand-in reads each of them as a global, and
   * rollup renames any top-level binding of the chunk that has the name of a
   * global it reads.
   */
  inner: Set<string>
}

/** What cannot be read as a variable in strict mode code. */
const NOT_A_VARIABLE = new Set(
  'arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'.split(
    ' ',
  ),
)

type Scope = Set<string>

export function declarationToJs(
  code: string,
  markerBase: string,
  fileName: string,
  /** Keep import attributes, for a TypeScript that reads them. */
  keepImportAttributes = true,
): DtsModule {
  const source = parseSource(code, 'typescript', fileName)
  const lineStarts = [0]
  for (let i = code.indexOf('\n'); i !== -1; i = code.indexOf('\n', i + 1))
    lineStarts.push(i + 1)
  const lineOf = (position: number) => {
    let low = 0
    let high = lineStarts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (lineStarts[mid] <= position) low = mid
      else high = mid - 1
    }
    return low
  }
  const { body } = source
  const index = source.index

  const declarations = new Map<string, Declaration>()
  const bindings = new Map<string, Group>()
  const keeps: Group[] = []
  const imports: string[] = []
  const reexports: string[] = []
  const localExports: [local: string, exported: string][] = []
  const importTypes = new Map<string, string>()
  let exportEquals: string | undefined
  let markerCount = 0

  const typeReferences: string[] = []
  for (const match of code.matchAll(
    /^\/\/\/\s*<reference\s+types\s*=\s*["']([^"']+)["']\s*\/>/gm,
  )) {
    typeReferences.push(match[1])
  }

  const topLevelNames = new Set<string>()
  for (const item of body) {
    for (const name of declaredNames(item)) topLevelNames.add(name)
  }
  let defaultName = '_default'
  while (topLevelNames.has(defaultName)) defaultName = '_' + defaultName

  function newGroup(): Group {
    const marker = `${MARKER_PREFIX}${markerBase}:${markerCount++}`
    const group: Group = {
      marker,
      declaration: { pieces: [], module: fileName, typeOnly: true },
      refs: [],
      inner: new Set(),
    }
    declarations.set(marker, group.declaration)
    return group
  }

  function groupFor(name: string): Group {
    let group = bindings.get(name)
    if (!group) {
      group = newGroup()
      bindings.set(name, group)
    }
    return group
  }

  /** The comments right before a statement: the JSDoc a declaration carries. */
  let previousEnd = 0
  function leadingComments(start: number): string {
    const between = code.slice(previousEnd, start)
    // Triple-slash directives are hoisted to the top of the chunk separately.
    const comments = between
      .replace(/^\s*\/\/\/\s*<reference[^\n]*$/gm, '')
      .trim()
    return comments ? comments + '\n' : ''
  }

  /**
   * Builds one piece of text out of a region of the code. `prefix` goes before
   * the region, and edits are recorded against the code's own positions.
   */
  function createPiece(
    group: Group,
    regionStart: number,
    prefix: string,
    typeOnly = false,
  ) {
    const piece: Piece = {
      text: prefix,
      edits: [],
      // The prefix is the comments before the region, which sit right above
      // it, and keywords on its own line.
      line: Math.max(
        0,
        lineOf(regionStart) - (prefix.match(/\n/g)?.length ?? 0),
      ),
    }
    if (!typeOnly) group.declaration.typeOnly = false
    const offset = prefix.length - regionStart
    group.declaration.pieces.push(piece)
    return {
      piece,
      append(text: string) {
        piece.text += text
      },
      name(start: number, end: number) {
        piece.edits.push({
          start: start + offset,
          end: end + offset,
          kind: 'name',
        })
      },
      /** A name the declaration binds in a scope of its own. */
      inner(name: string) {
        group.inner.add(name)
      },
      /** A name inserted into the text rather than taken from the code. */
      insertedName(at: number, length: number) {
        piece.edits.push({ start: at, end: at + length, kind: 'name' })
      },
      ref(start: number, end: number, expression: string) {
        piece.edits.push({
          start: start + offset,
          end: end + offset,
          kind: 'ref',
          index: group.refs.length,
        })
        group.refs.push(expression)
      },
    }
  }

  type PieceBuilder = ReturnType<typeof createPiece>

  const importTypeNames = new Set<string>()
  // First in the stand-in, so they lead the chunk's imports as they always
  // have.
  const importTypeImports: string[] = []
  function importTypeNamespace(specifier: string): string {
    let local = importTypes.get(specifier)
    if (!local) {
      // Named after the module, as it would be written by hand:
      // `import("react/jsx-runtime")` reads `react_jsx_runtime`. Rollup renames
      // it if the chunk has the name already; this module must not.
      const base =
        specifier
          .replace(/^[./]+/, '')
          .replace(/\.(d\.)?[cm]?[jt]sx?$/, '')
          .replace(/[^\w$]+/g, '_')
          .replace(/^(\d)/, '_$1') || 'module'
      local = base
      for (
        let i = 1;
        topLevelNames.has(local) || importTypeNames.has(local);
        i++
      )
        local = `${base}$${i}`
      importTypeNames.add(local)
      importTypes.set(specifier, local)
      importTypeImports.push(
        `import * as ${local} from ${JSON.stringify(specifier)};`,
      )
    }
    return local
  }

  // --- references -----------------------------------------------------------

  function collectRefs(node: any, builder: PieceBuilder, scopes: Scope[]) {
    const isShadowed = (name: string) => scopes.some((s) => s.has(name))

    /** `A`, `A.B.C` (types) or `a.b.c` (expressions) as one reference. */
    function entity(node: any) {
      const parts: string[] = []
      let current = node
      while (current) {
        if (current.type === 'Identifier') {
          parts.unshift(current.value)
          break
        }
        if (current.type === 'TsQualifiedName') {
          parts.unshift(current.right.value)
          current = current.left
        } else if (
          current.type === 'MemberExpression' &&
          current.property.type === 'Identifier'
        ) {
          parts.unshift(current.property.value)
          current = current.object
        } else {
          // `this.x`, `a[b]`, ...: only what can be read by name is a reference.
          visit(current)
          return
        }
      }
      if (isShadowed(parts[0])) return
      builder.ref(index(node.span.start), index(node.span.end), parts.join('.'))
    }

    function pattern(node: any) {
      if (!node) return
      switch (node.type) {
        case 'Identifier':
          return visit(node.typeAnnotation)
        case 'RestElement':
          pattern(node.argument)
          return visit(node.typeAnnotation)
        case 'AssignmentPattern':
          return pattern(node.left)
        case 'ArrayPattern':
          node.elements.forEach(pattern)
          return visit(node.typeAnnotation)
        case 'ObjectPattern':
          for (const property of node.properties) {
            if (property.type === 'KeyValuePatternProperty')
              pattern(property.value)
            else if (property.type === 'RestElement') pattern(property)
          }
          return visit(node.typeAnnotation)
        case 'Parameter':
          return pattern(node.pat)
        case 'TsParameterProperty':
          return pattern(node.param)
        default:
          return visit(node)
      }
    }

    function withScope(names: Iterable<string>, run: () => void) {
      const scope = new Set(names)
      if (!scope.size) return run()
      for (const name of scope) builder.inner(name)
      scopes.push(scope)
      try {
        run()
      } finally {
        scopes.pop()
      }
    }

    function visit(node: any): void {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) {
        for (const child of node) visit(child)
        return
      }
      switch (node.type) {
        case 'Identifier':
          // Only reached in a reference position.
          return entity(node)
        case 'TsTypeReference':
          entity(node.typeName)
          return visit(node.typeParams)
        case 'TsQualifiedName':
          return entity(node)
        case 'MemberExpression':
          if (node.property.type === 'Computed') {
            visit(node.object)
            return visit(node.property.expression)
          }
          return entity(node)
        case 'TsTypeQuery':
          if (node.exprName.type === 'TsImportType') visit(node.exprName)
          else entity(node.exprName)
          return visit(node.typeArguments)
        case 'TsExpressionWithTypeArguments':
          entity(node.expression)
          return visit(node.typeArguments)
        case 'TsImportType':
          return importType(node)
        case 'TsTypePredicate':
          return visit(node.typeAnnotation)
        case 'TsTypeParameter':
          visit(node.constraint)
          return visit(node.default)
        case 'TsMappedType':
          return withScope([node.typeParam.name.value], () => {
            visit(node.typeParam.constraint)
            visit(node.nameType)
            visit(node.typeAnnotation)
          })
        case 'TsConditionalType': {
          visit(node.checkType)
          withScope(inferNames(node.extendsType), () => {
            visit(node.extendsType)
            visit(node.trueType)
          })
          return visit(node.falseType)
        }
        case 'TsInferType':
          return visit(node.typeParam.constraint)
        case 'TsModuleBlock': {
          const names = new Set<string>()
          for (const item of node.body)
            for (const name of declaredNames(item)) names.add(name)
          return withScope(names, () => visit(node.body))
        }
        case 'ExportSpecifier':
          return visit(node.orig)
        case 'Computed':
          return visit(node.expression)
      }

      const typeParams = node.typeParams ?? node.typeParameters
      const typeParamNames: string[] =
        typeParams?.type === 'TsTypeParameterDeclaration'
          ? typeParams.parameters.map((p: any) => p.name.value)
          : []
      withScope(typeParamNames, () => {
        for (const key in node) {
          if (key === 'span' || key === 'ctxt' || key === 'type') continue
          const value = node[key]
          if (!value || typeof value !== 'object') continue
          // Binding names, member names and labels are not references.
          if (key === 'identifier' || key === 'label') continue
          if (key === 'param') {
            pattern(value)
            continue
          }
          if (key === 'id') {
            if (node.type === 'VariableDeclarator') pattern(value)
            continue
          }
          if (key === 'key') {
            if (node.computed) visit(value)
            else if (value.type === 'Computed') visit(value.expression)
            continue
          }
          if (
            key === 'params' &&
            node.type !== 'TsTypeParameterInstantiation'
          ) {
            value.forEach(pattern)
            continue
          }
          visit(value)
        }
      })
    }

    function importType(node: any) {
      const local = importTypeNamespace(node.argument.value)
      const start = index(node.span.start)
      if (node.qualifier) {
        const parts: string[] = []
        let current = node.qualifier
        while (current.type === 'TsQualifiedName') {
          parts.unshift(current.right.value)
          current = current.left
        }
        parts.unshift(current.value)
        builder.ref(
          start,
          index(node.qualifier.span.end),
          `${local}.${parts.join('.')}`,
        )
      } else {
        // `import('x')` on its own, as in `typeof import('x')`: up to the `)`.
        const close = code.indexOf(')', index(node.argument.span.end))
        builder.ref(start, close + 1, local)
      }
      visit(node.typeArguments)
    }

    visit(node)
  }

  // --- statements -----------------------------------------------------------

  /**
   * Adds one declaration to the stand-in for its binding. `region` is where its
   * text starts in the code; `prefix` replaces whatever came before it
   * (`export`, `export default`).
   */
  function addDeclaration(
    node: any,
    statementStart: number,
    exportAs: 'default' | 'named' | undefined,
  ) {
    const regionStart = index(node.span.start)
    const regionEnd = index(node.span.end)
    const leading = leadingComments(statementStart)

    if (node.type === 'VariableDeclaration') {
      const firstStart = index(node.declarations[0].span.start)
      const header =
        (node.declare ? '' : 'declare ') + code.slice(regionStart, firstStart)
      node.declarations.forEach((declarator: any, i: number) => {
        const name = declarator.id.value as string
        const group = groupFor(name)
        const start = index(declarator.span.start)
        const builder = createPiece(
          group,
          start,
          (i === 0 ? leading : '') + header,
        )
        builder.append(code.slice(start, index(declarator.span.end)) + ';')
        builder.name(
          index(declarator.id.span.start),
          index(declarator.id.span.start) + name.length,
        )
        collectRefs(declarator, builder, [])
        if (exportAs) localExports.push([name, name])
      })
      return
    }

    if (
      node.type === 'TsModuleDeclaration' &&
      (node.global || node.id.type !== 'Identifier')
    ) {
      return addKeep(node, statementStart)
    }

    const id = node.id ?? node.identifier
    const name: string = id?.value ?? defaultName
    const group = groupFor(name)
    const needsDeclare =
      node.type !== 'TsInterfaceDeclaration' &&
      node.type !== 'TsTypeAliasDeclaration' &&
      !node.declare &&
      !(node.type === 'TsModuleDeclaration' && node.global)
    const text = code.slice(regionStart, regionEnd)
    let prefix = leading + (needsDeclare ? 'declare ' : '')
    let start = regionStart
    if (!id) {
      // `export default function (): void` — the declaration needs a name to
      // be anything but the default export. It goes right after the keyword.
      const keyword = /^(abstract\s+)?(class|function)\b/.exec(text)
      const at = keyword ? keyword[0].length : 0
      prefix += text.slice(0, at) + ' ' + name
      start = regionStart + at
      while (/\s/.test(code[start])) start++
    }
    const builder = createPiece(
      group,
      start,
      prefix,
      node.type === 'TsInterfaceDeclaration' ||
        node.type === 'TsTypeAliasDeclaration',
    )
    builder.append(code.slice(start, regionEnd))
    if (id) builder.name(index(id.span.start), index(id.span.end))
    else builder.insertedName(prefix.length - name.length, name.length)
    // Function overloads and declaration merging repeat a name: each one is a
    // piece of the same stand-in.
    collectRefs(node, builder, [])
    if (exportAs)
      localExports.push([name, exportAs === 'default' ? 'default' : name])
  }

  function addKeep(node: any, statementStart: number) {
    const group = newGroup()
    keeps.push(group)
    const start = index(node.span.start)
    const builder = createPiece(group, start, leadingComments(statementStart))
    builder.append(code.slice(start, index(node.span.end)))
    collectRefs(node, builder, [])
  }

  /**
   * The import attributes of a statement with a module source, as written,
   * such as ` with { type: 'css' }`. Rollup keeps them on external imports.
   * Dropped for a TypeScript before 5.3, as its declarations have always been:
   * it cannot parse them in the output.
   */
  function attributes(item: any): string {
    if (!keepImportAttributes) return ''
    const rest = code
      .slice(index(item.source.span.end), index(item.span.end))
      .replace(/;\s*$/, '')
      .trim()
    return rest ? ` ${rest}` : ''
  }

  for (const item of body as any[]) {
    const statementStart = index(item.span.start)
    switch (item.type) {
      case 'ImportDeclaration': {
        // Side-effect imports mean nothing to declarations.
        if (!item.specifiers.length) break
        const named: string[] = []
        const head: string[] = []
        for (const specifier of item.specifiers) {
          const local = specifier.local.value
          if (specifier.type === 'ImportDefaultSpecifier') head.push(local)
          else if (specifier.type === 'ImportNamespaceSpecifier')
            head.push(`* as ${local}`)
          else {
            const imported = specifier.imported
              ? specifier.imported.type === 'Identifier'
                ? specifier.imported.value
                : specifier.imported.raw
              : local
            named.push(imported === local ? local : `${imported} as ${local}`)
          }
        }
        // A default import and a namespace import cannot share braces.
        const clauses = [...head]
        if (named.length) clauses.push(`{ ${named.join(', ')} }`)
        imports.push(
          `import ${clauses.join(', ')} from ${item.source.raw}${attributes(item)};`,
        )
        break
      }
      case 'ExportAllDeclaration':
        reexports.push(`export * from ${item.source.raw}${attributes(item)};`)
        break
      case 'ExportNamedDeclaration': {
        const specifiers: string[] = []
        for (const specifier of item.specifiers) {
          if (specifier.type === 'ExportNamespaceSpecifier') {
            reexports.push(
              `export * as ${moduleExportName(specifier.name)} from ${item.source.raw}${attributes(item)};`,
            )
          } else if (specifier.type === 'ExportDefaultSpecifier') {
            specifiers.push(`default as ${specifier.exported.value}`)
          } else {
            const orig = moduleExportName(specifier.orig)
            const exported = specifier.exported
              ? moduleExportName(specifier.exported)
              : orig
            if (item.source) {
              specifiers.push(
                orig === exported ? orig : `${orig} as ${exported}`,
              )
            } else {
              localExports.push([orig, exported])
            }
          }
        }
        if (item.source && specifiers.length)
          reexports.push(
            `export { ${specifiers.join(', ')} } from ${item.source.raw}${attributes(item)};`,
          )
        break
      }
      case 'ExportDeclaration':
        addDeclaration(item.declaration, statementStart, 'named')
        break
      case 'ExportDefaultDeclaration':
        addDeclaration(item.decl, statementStart, 'default')
        break
      case 'ExportDefaultExpression':
        if (item.expression.type === 'Identifier')
          localExports.push([item.expression.value, 'default'])
        break
      case 'TsExportAssignment':
        if (item.expression.type === 'Identifier') {
          exportEquals = item.expression.value
          localExports.push([item.expression.value, 'default'])
        }
        break
      case 'TsImportEqualsDeclaration':
        if (item.moduleRef.type === 'TsExternalModuleReference') {
          imports.push(
            `import * as ${item.id.value} from ${item.moduleRef.expression.raw};`,
          )
          if (item.isExport) localExports.push([item.id.value, item.id.value])
        } else {
          const group = groupFor(item.id.value)
          const start = index(item.span.start)
          const builder = createPiece(
            group,
            start,
            leadingComments(statementStart),
          )
          builder.append(code.slice(start, index(item.span.end)))
          builder.name(index(item.id.span.start), index(item.id.span.end))
          collectRefs(item.moduleRef, builder, [])
          if (item.isExport) localExports.push([item.id.value, item.id.value])
        }
        break
      case 'TsInterfaceDeclaration':
      case 'TsTypeAliasDeclaration':
      case 'TsEnumDeclaration':
      case 'ClassDeclaration':
      case 'FunctionDeclaration':
      case 'VariableDeclaration':
      case 'TsModuleDeclaration':
        addDeclaration(item, statementStart, undefined)
        break
      case 'EmptyStatement':
        break
      default:
        addKeep(item, statementStart)
    }
    previousEnd = index(item.span.end)
  }

  const lines = [...importTypeImports, ...imports, ...reexports]
  const standIn = (group: Group, name: string) => {
    // After the references, so their positions in the array stay theirs. A
    // name this module binds at the top level is no global here, and the
    // chunk already keeps it apart from every other module's names.
    const globals = [...group.inner].filter(
      (inner) =>
        /^[A-Za-z_$][\w$]*$/.test(inner) &&
        !NOT_A_VARIABLE.has(inner) &&
        !topLevelNames.has(inner),
    )
    const elements = [JSON.stringify(group.marker), ...group.refs, ...globals]
    return `function ${name}() { return [${elements.join(', ')}] }`
  }
  for (const [name, group] of bindings) lines.push(standIn(group, name))
  for (const group of keeps) {
    lines.push(`${KEEP_CALLEE}(${standIn(group, '')});`)
  }
  // Overloads and merged declarations export the same name more than once.
  const exported = new Map<string, string>()
  for (const [local, name] of localExports) exported.set(name, local)
  if (exported.size) {
    lines.push(
      `export { ${[...exported]
        .map(([name, local]) =>
          local === name ? local : `${local} as ${name}`,
        )
        .join(', ')} };`,
    )
  }

  return {
    code: lines.join('\n') + '\n',
    declarations,
    typeReferences,
    exportEquals,
  }
}

function moduleExportName(node: any): string {
  return node.type === 'Identifier' ? node.value : node.raw
}

function inferNames(node: any): string[] {
  const names: string[] = []
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    if (n.type === 'TsInferType') names.push(n.typeParam.name.value)
    // Nested conditional types scope their own `infer`s.
    if (n.type === 'TsConditionalType') return walk(n.checkType)
    for (const key in n) if (key !== 'span') walk(n[key])
  }
  walk(node)
  return names
}

/** Names a statement declares in its scope. */
function declaredNames(item: any): string[] {
  const node =
    item.type === 'ExportDeclaration'
      ? item.declaration
      : item.type === 'ExportDefaultDeclaration'
        ? item.decl
        : item
  switch (node.type) {
    case 'VariableDeclaration':
      return node.declarations.map((d: any) => d.id.value).filter(Boolean)
    case 'TsModuleDeclaration':
      return node.id.type === 'Identifier' && !node.global
        ? [node.id.value]
        : []
    case 'ImportDeclaration':
      return node.specifiers.map((s: any) => s.local.value)
    case 'TsImportEqualsDeclaration':
      return [node.id.value]
    default: {
      const id = node.id ?? node.identifier
      return id?.type === 'Identifier' ? [id.value] : []
    }
  }
}
