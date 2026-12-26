import { expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

const files = {
  'package.json': {
    name: 'json-named',
    version: '1.2.3',
    type: 'module',
    exports: { types: './dist/index.d.ts', default: './dist/index.js' },
  },
  'tsconfig.json': {
    compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
  },
}

it('types the properties of a JSON module as named exports', async () => {
  const out = await bunchee.run({
    ...files,
    'src/index.ts': `export { version } from '../package.json'\nexport { list, nested as renamed } from './data.json'\n`,
    'src/data.json': `{ "list": [1], "nested": { "a": true }, "class": 1, "not-a-name": 2, "_default": 3 }`,
  })
  expect(out).toSucceed()
  expect(out.dist.read('index.js')).toContain('1.2.3')
  expect(out.dist.read('index.d.ts')).toMatchInlineSnapshot(`
    "declare const version: string;

    declare const list: number[];
    declare const nested: {
        a: boolean;
    };

    export { list, nested as renamed, version };
    "
  `)
})

it('leaves out the named exports when only the default is used', async () => {
  const out = await bunchee.run({
    ...files,
    'src/index.ts': `import data from './data.json'\nexport { data }\n`,
    'src/data.json': `{ "a": 1, "b": "two" }`,
  })
  expect(out).toSucceed()
  expect(out.dist.read('index.d.ts')).toMatchInlineSnapshot(`
    "declare const _default: {
        a: number;
        b: string;
    };

    export { _default as data };
    "
  `)
})
