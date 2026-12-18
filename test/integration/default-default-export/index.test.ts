import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - default-default-export', () => {
  const out = bunchee.once(__dirname)

  it('should not export esm module in cjs file', async () => {
    const distFiles = out.dist.files()
    expect(distFiles).toEqual([
      'a.cjs',
      'a.d.cts',
      'a.d.ts',
      'a.js',
      'b.cjs',
      'b.d.cts',
      'b.d.ts',
      'b.js',
      'c.js',
    ])
    const contents = out.dist.contents()
    expect(contents['a.cjs']).toMatchInlineSnapshot(`
      "var b = require('./b.cjs');

      const a = 'a';

      exports.b = b.b;
      exports.a = a;
      "
    `)
    expect(contents['a.js']).toMatchInlineSnapshot(`
      "export { b } from './b.js';

      const a = 'a';

      export { a };
      "
    `)
    expect(contents['c.js']).toMatchInlineSnapshot(`
      "import { a } from './a.js';

      const c = \`c\${a}\`;

      export { c };
      "
    `)
  })
})
