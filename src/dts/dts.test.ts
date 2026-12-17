import { mkdtempSync, mkdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { rollup } from 'rollup'
import { describe, expect, test } from 'vitest'
import { readsImportAttributes } from './emit'
import { dts } from './index'

/**
 * Bundles hand-written declaration files, which the plugin reads as they are,
 * so the stand-in round trip is tested without running the compiler.
 */
async function bundle(
  files: Record<string, string>,
  input: Record<string, string> = { index: 'index.d.ts' },
  { typescriptReadsImportAttributes = true } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'bunchee-dts-test-'))
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), content)
  }
  const build = await rollup({
    input: Object.fromEntries(
      Object.entries(input).map(([key, file]) => [key, join(dir, file)]),
    ),
    plugins: [
      dts({
        emitter: {
          ensure: async () => {},
          invalidate() {},
          declarationFile: () => undefined,
          sourceFiles: () => [],
          include: async () => {},
          readsImportAttributes: typescriptReadsImportAttributes,
        },
        resolveOptions: {},
      }),
    ],
    onwarn(warning) {
      throw new Error(warning.message)
    },
  })
  const { output } = await build.generate({
    dir: join(dir, 'dist'),
    // Modules here are `.d.ts` files, so chunk names end in `.d`.
    chunkFileNames: (chunk) => chunk.name.replace(/\.d$/, '') + '.d.ts',
    entryFileNames: '[name].d.ts',
  })
  return Object.fromEntries(
    output.map((chunk) => [
      chunk.fileName,
      chunk.type === 'chunk' ? chunk.code : '',
    ]),
  )
}

describe('import attributes', () => {
  const files = {
    'index.d.ts': [
      `import sheet from './styles.css' with { type: 'css' };`,
      `export { default as data } from 'pkg/data.json' with { type: 'json' };`,
      `export * from 'pkg/all.json' assert { type: 'json' };`,
      `export type Styled = { sheet: typeof sheet };`,
      '',
    ].join('\n'),
  }

  test('are kept, written with `with`, for TypeScript 5.3 and later', async () => {
    const out = await bundle(files)
    expect(out['index.d.ts']).toContain(
      `import sheet from './styles.css' with { type: "css" };`,
    )
    expect(out['index.d.ts']).toContain(
      `export { default as data } from 'pkg/data.json' with { type: "json" };`,
    )
    expect(out['index.d.ts']).toContain(
      `export * from 'pkg/all.json' with { type: "json" };`,
    )
  })

  test('are dropped for a TypeScript that cannot parse them', async () => {
    const out = await bundle(files, undefined, {
      typescriptReadsImportAttributes: false,
    })
    expect(out['index.d.ts']).toContain(`import sheet from './styles.css';`)
    expect(out['index.d.ts']).toContain(
      `export { default as data } from 'pkg/data.json';`,
    )
    expect(out['index.d.ts']).not.toMatch(/\b(with|assert) \{/)
  })

  test('TypeScript reads `with` from 5.3', () => {
    expect(readsImportAttributes('5.2.2')).toBe(false)
    expect(readsImportAttributes('5.3.0-beta')).toBe(true)
    expect(readsImportAttributes('5.9.3')).toBe(true)
    expect(readsImportAttributes('6.0.2')).toBe(true)
    expect(readsImportAttributes('7.1.2')).toBe(true)
    expect(readsImportAttributes('4.9.5')).toBe(false)
  })
})

describe('dts bundling', () => {
  test('keeps what the entry uses and drops the rest', async () => {
    const out = await bundle({
      'index.d.ts': `import { A } from './a';\nexport interface Root { a: A }\n`,
      'a.d.ts': `/** Doc of A */\nexport interface A { b: B }\ninterface B {}\nexport type Unused = string;\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "/** Doc of A */
      interface A { b: B }
      interface B {}

      interface Root { a: A }

      export type { Root };
      "
    `)
  })

  test('renames clashing names in declarations and in references', async () => {
    const out = await bundle({
      'index.d.ts': `import { Options as AOptions } from './a';\nexport interface Options { a: AOptions }\n`,
      'a.d.ts': `export interface Options { x: number }\n`,
    })
    expect(out['index.d.ts']).toContain('interface Options$1 { x: number }')
    expect(out['index.d.ts']).toContain('interface Options { a: Options$1 }')
  })

  test('does not take type parameters for module names', async () => {
    const out = await bundle({
      'index.d.ts': `import { T as Imported } from './a';\nexport type Box<T> = { value: T; other: Imported };\nexport type Map<K> = { [P in keyof K]: K[P] extends infer U ? U : never };\n`,
      'a.d.ts': `export type T = number;\n`,
    })
    expect(out['index.d.ts']).toContain(
      'type Box<T> = { value: T; other: T$1 };',
    )
    expect(out['index.d.ts']).toContain('type T$1 = number;')
    expect(out['index.d.ts']).toContain(
      'type Map<K> = { [P in keyof K]: K[P] extends infer U ? U : never };',
    )
  })

  test('resolves namespace imports and import types to the declarations', async () => {
    const out = await bundle({
      'index.d.ts': `import * as ns from './a';\nexport declare const x: ns.A;\nexport declare const y: import('./a').B<string>;\n`,
      'a.d.ts': `export interface A {}\nexport type B<T> = T[];\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "interface A {}
      type B<T> = T[];

      declare const x: A;
      declare const y: B<string>;

      export { x, y };
      "
    `)
  })

  test('keeps external imports, including import types', async () => {
    const out = await bundle({
      'index.d.ts': `import { FC } from 'react';\nexport declare const C: FC;\nexport declare const D: import('react/jsx-runtime').JSX.Element;\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "import * as react_jsx_runtime from 'react/jsx-runtime';
      import { FC } from 'react';

      declare const C: FC;
      declare const D: react_jsx_runtime.JSX.Element;

      export { C, D };
      "
    `)
  })

  test('keeps overloads and merged declarations together', async () => {
    const out = await bundle({
      'index.d.ts': `export declare function f(a: string): string;\nexport declare function f(a: number): number;\nexport interface I { a: 1 }\nexport interface I { b: 2 }\nexport declare namespace f { const version: string }\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "declare function f(a: string): string;
      declare function f(a: number): number;
      declare namespace f { const version: string }
      interface I { a: 1 }
      interface I { b: 2 }

      export { f };
      export type { I };
      "
    `)
  })

  test('keeps module augmentation and global declarations', async () => {
    const out = await bundle({
      'index.d.ts': `/// <reference types="node" />\nimport { A } from './a';\nexport {};\ndeclare global { interface Window { a: A } }\ndeclare module 'm' { interface Q {} }\n`,
      'a.d.ts': `export interface A {}\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "/// <reference types="node" />
      interface A {}

      declare global { interface Window { a: A } }
      declare module 'm' { interface Q {} }
      export { };
      "
    `)
  })

  test('names anonymous default exports', async () => {
    const out = await bundle({
      'index.d.ts': `export default function (a: string): void;\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "declare function _default(a: string): void;

      export { _default as default };
      "
    `)
  })

  test('writes `export =` back', async () => {
    const out = await bundle({
      'index.d.ts': `declare function fn(): void;\nexport = fn;\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "declare function fn(): void;

      export = fn;
      "
    `)
  })

  test('re-exports a namespace that rollup turns into an object', async () => {
    const out = await bundle({
      'index.d.ts': `import * as utils from './utils';\nexport { utils };\n`,
      'utils.d.ts': `export declare function a(): void;\nexport type B = string;\n`,
    })
    expect(out['index.d.ts']).toMatchInlineSnapshot(`
      "declare function a(): void;
      type B = string;

      declare namespace utils_d {
        export { B, a };
      }

      export { utils_d as utils };
      "
    `)
  })

  test('imports shared chunks by their runtime file', async () => {
    const out = await bundle(
      {
        'a.d.ts': `import { S } from './shared';\nexport declare const a: S;\n`,
        'b.d.ts': `import { S } from './shared';\nexport declare const b: S;\n`,
        'shared.d.ts': `export interface S {}\n`,
      },
      { a: 'a.d.ts', b: 'b.d.ts' },
    )
    expect(out['a.d.ts']).toContain(`from './shared.js'`)
    expect(out['shared.d.ts']).toContain('interface S {}')
  })

  test('handles non-ASCII text in declarations', async () => {
    const out = await bundle({
      'index.d.ts': `/** 中文注释 😀 */\nexport declare const 名前: string;\nexport interface Foo { a: '日本' }\n`,
    })
    expect(out['index.d.ts']).toContain(
      '/** 中文注释 😀 */\ndeclare const 名前: string;',
    )
    expect(out['index.d.ts']).toContain(`interface Foo { a: '日本' }`)
  })
})
