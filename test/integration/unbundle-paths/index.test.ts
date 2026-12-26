import path from 'path'
import { pathToFileURL } from 'url'
import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

const load = (dir: string, file: string) =>
  import(/* @vite-ignore */ pathToFileURL(path.join(dir, file)).href)

const helper = {
  'src/index.js': `export { value } from './utils/value'`,
  'src/utils/value.js': `export const value = 42`,
}

test('formats with the same extension get internal modules of their own', async () => {
  const out = await bunchee.run(
    {
      'package.json': {
        name: 'same-extension',
        exports: {
          module: './dist/es/index.js',
          default: './dist/cjs/index.js',
        },
      },
      ...helper,
    },
    { args: ['--unbundle'] },
  )
  expect(out).toSucceed()
  expect(out.dist.files()).toEqual([
    'cjs/index.js',
    'cjs/utils/value.js',
    'es/index.js',
    'es/utils/value.js',
  ])
  expect(out.dist.read('es/utils/value.js')).toContain('export {')
  expect(out.dist.read('cjs/utils/value.js')).toContain('exports.value')
})

test('formats that cannot be told apart by path are an error', async () => {
  const out = await bunchee.run(
    {
      'package.json': {
        name: 'same-directory',
        exports: {
          module: './dist/index.esm.js',
          default: './dist/index.js',
        },
      },
      ...helper,
    },
    { args: ['--unbundle'] },
  )
  expect(out.code).not.toBe(0)
  expect(out.stderr).toContain('BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT')
  expect(out.stderr).toMatch(/as both (esm and cjs|cjs and esm)/)
})

test('files of the package outside src are written to _root', async () => {
  const out = await bunchee.run(
    {
      'package.json': {
        name: 'root-files',
        version: '1.2.3',
        type: 'module',
        exports: './dist/index.js',
      },
      'src/index.js': `export { version } from '../package.json'\nexport { shared } from '../shared/a'`,
      'shared/a.js': `export const shared = 'shared'`,
    },
    { args: ['--unbundle'] },
  )
  expect(out).toSucceed()
  expect(out.dist.files()).toEqual([
    '_root/package.json.js',
    '_root/shared/a.js',
    'index.js',
  ])
  const built = await load(out.dir, 'dist/index.js')
  expect(built).toMatchObject({ version: '1.2.3', shared: 'shared' })
})

test('sources of another workspace package are written to _vendor, with types', async () => {
  const out = await bunchee.run(
    {
      'package.json': {
        name: 'app',
        type: 'module',
        exports: { types: './dist/index.d.ts', default: './dist/index.js' },
      },
      'tsconfig.json': {},
      'src/index.ts': `import { shared, type Shared } from '../packages/shared/src/index'\nexport const app: Shared = shared`,
      'packages/shared/package.json': { name: '@scope/shared' },
      'packages/shared/src/index.ts': `export interface Shared { a: number }\nexport const shared: Shared = { a: 1 }`,
    },
    { args: ['--unbundle'] },
  )
  expect(out).toSucceed()
  expect(out.dist.files()).toEqual([
    '_vendor/@scope/shared/src/index.d.ts',
    '_vendor/@scope/shared/src/index.js',
    'index.d.ts',
    'index.js',
  ])
  expect(out.dist.read('index.d.ts')).toContain(
    `'./_vendor/@scope/shared/src/index.js'`,
  )
  expect((await load(out.dir, 'dist/index.js')).app).toEqual({ a: 1 })
})

test('two versions of a dependency are both kept', async () => {
  const dep = (version: string) => ({
    name: 'x',
    version,
    type: 'module',
    main: 'index.js',
  })
  const out = await bunchee.run(
    {
      'package.json': {
        name: 'versions',
        type: 'module',
        exports: './dist/index.js',
        devDependencies: { x: '1', y: '1' },
      },
      'src/index.js': `export { v } from 'x'\nexport { y } from 'y'`,
      'node_modules/x/package.json': dep('1.0.0'),
      'node_modules/x/index.js': `export const v = 'x1'`,
      'node_modules/y/package.json': { ...dep('1.0.0'), name: 'y' },
      'node_modules/y/index.js': `import { v } from 'x'\nexport const y = 'y' + v`,
      'node_modules/y/node_modules/x/package.json': dep('2.0.0'),
      'node_modules/y/node_modules/x/index.js': `export const v = 'x2'`,
    },
    { args: ['--unbundle'] },
  )
  expect(out).toSucceed()
  expect(out.dist.files()).toEqual([
    '_vendor/x/index.js',
    '_vendor/x@2.0.0/index.js',
    '_vendor/y/index.js',
    'index.js',
  ])
  const built = await load(out.dir, 'dist/index.js')
  expect(built).toMatchObject({ v: 'x1', y: 'yx2' })
})
