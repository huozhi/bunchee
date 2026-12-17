import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { transformSync } from '@swc/core'
import { compilerOptionsToSwc, mergeOptions, swc, toSwcTarget } from './swc'

describe('toSwcTarget', () => {
  it('keeps the targets swc knows', () => {
    expect(toSwcTarget('ES2022')).toBe('es2022')
    expect(toSwcTarget('ESNext')).toBe('esnext')
    expect(toSwcTarget(undefined)).toBeUndefined()
  })

  it('turns years swc does not know into the newest it does', () => {
    expect(toSwcTarget('ES2026')).toBe('es2024')
    expect(toSwcTarget('es2025')).toBe('es2024')
    expect(compilerOptionsToSwc({ target: 'ES2026' }).jsc?.target).toBe(
      'es2024',
    )
    // swc fails the whole transform on a target it does not know.
    expect(() =>
      transformSync('export const a = 1', {
        jsc: { target: toSwcTarget('ES2026') },
      }),
    ).not.toThrow()
  })
})

describe('compilerOptionsToSwc', () => {
  it('follows the JSX options', () => {
    expect(
      compilerOptionsToSwc({ jsx: 'react-jsx', jsxImportSource: 'preact' }).jsc
        ?.transform?.react,
    ).toMatchObject({ runtime: 'automatic', importSource: 'preact' })
    expect(
      compilerOptionsToSwc({ jsx: 'react', jsxFactory: 'h' }).jsc?.transform
        ?.react,
    ).toMatchObject({ runtime: 'classic', pragma: 'h' })
    expect(
      compilerOptionsToSwc({ jsx: 'react-jsxdev' }).jsc?.transform?.react,
    ).toMatchObject({ runtime: 'automatic', development: true })
  })

  it('uses TypeScript decorators with experimentalDecorators', () => {
    expect(
      compilerOptionsToSwc({
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
      }).jsc?.transform,
    ).toMatchObject({
      legacyDecorator: true,
      decoratorVersion: '2021-12',
      decoratorMetadata: true,
    })
    expect(compilerOptionsToSwc({}).jsc?.transform).toMatchObject({
      legacyDecorator: false,
      decoratorVersion: '2022-03',
    })
  })

  it('resolves paths from their base', () => {
    expect(
      compilerOptionsToSwc({ paths: { '@/*': ['src/*'] }, pathsBasePath: '/p' })
        .jsc,
    ).toMatchObject({ baseUrl: '/p', paths: { '@/*': ['src/*'] } })
    expect(
      compilerOptionsToSwc({ baseUrl: '/b', paths: {}, pathsBasePath: '/p' })
        .jsc?.baseUrl,
    ).toBe('/b')
    expect(compilerOptionsToSwc({}).jsc).not.toHaveProperty('baseUrl')
  })
})

describe('mergeOptions', () => {
  it('merges objects deeply and replaces arrays and values', () => {
    expect(
      mergeOptions(
        { a: { b: 1, c: [1, 2] }, d: 1, e: 1 },
        { a: { c: [3] }, d: 2, e: undefined },
      ),
    ).toEqual({ a: { b: 1, c: [3] }, d: 2, e: 1 })
  })
})

describe('resolveId', () => {
  const root = mkdtempSync(join(tmpdir(), 'bunchee-swc-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  for (const file of [
    'src/index.ts',
    'src/a.ts',
    'src/b.tsx',
    'src/c.mts',
    'src/dir/index.ts',
    'src/style.css',
  ]) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), '')
  }
  const plugin = swc({
    include: /\.[cm]?[jt]sx?$/,
    exclude: 'node_modules',
    compilerOptions: undefined,
    swcOptions: {},
  })
  const importer = join(root, 'src/index.ts')
  const resolveId = (id: string, from: string | undefined) =>
    (plugin.resolveId as Function).call({}, id, from, {})

  it('finds TypeScript sources the way TypeScript does', async () => {
    expect(await resolveId('./a', importer)).toBe(join(root, 'src/a.ts'))
    expect(await resolveId('./a.js', importer)).toBe(join(root, 'src/a.ts'))
    expect(await resolveId('./b', importer)).toBe(join(root, 'src/b.tsx'))
    expect(await resolveId('./c', importer)).toBe(join(root, 'src/c.mts'))
    expect(await resolveId('./dir', importer)).toBe(
      join(root, 'src/dir/index.ts'),
    )
  })

  it('leaves other imports to other plugins', async () => {
    expect(await resolveId('./style.css', importer)).toBe(null)
    expect(await resolveId('./missing', importer)).toBe(null)
    expect(await resolveId('react', importer)).toBe(null)
    expect(await resolveId('./a', undefined)).toBe(null)
    expect(await resolveId('./a', join(root, 'src/style.css'))).toBe(null)
  })
})
