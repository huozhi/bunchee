import { expect, describe, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration exports-order', () => {
  const out = bunchee.once(__dirname)

  it('should work with exports order', async () => {
    const files = out.dist.files()
    const contents = out.dist.contents()
    expect(files).toEqual([
      'a.cjs',
      'a.d.cts',
      'a.d.ts',
      'a.edge-light.d.ts',
      'a.edge-light.js',
      'a.js',
      'index.cjs',
      'index.d.cts',
      'index.d.ts',
      'index.edge-light.d.ts',
      'index.edge-light.js',
      'index.js',
    ])

    expect(contents['a.cjs']).toMatchInlineSnapshot(`
      "const foo = 'foo';

      exports.foo = foo;
      "
    `)
    expect(contents['a.edge-light.js']).toMatchInlineSnapshot(`
      "const foo = 'foo';

      export { foo };
      "
    `)
    expect(contents['a.js']).toMatchInlineSnapshot(`
      "const foo = 'foo';

      export { foo };
      "
    `)

    expect(contents['index.cjs']).toMatchInlineSnapshot(`
      "var a = require('./a.cjs');



      exports.foo = a.foo;
      "
    `)
    expect(contents['index.edge-light.js']).toMatchInlineSnapshot(`
      "export { foo } from './a.edge-light.js';
      "
    `)
    expect(contents['index.js']).toMatchInlineSnapshot(`
      "export { foo } from './a.js';
      "
    `)
  })
})
