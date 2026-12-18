import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - default-default-export-different-ext', () => {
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
      'c.cjs',
    ])

    const contents = out.dist.contents()
    // TODO: add to contents
    for (const file in contents) {
      if (file.includes('.d.')) {
        delete contents[file]
      }
    }
    expect(contents).toMatchInlineSnapshot(`
      {
        "a.cjs": "var b = require('./b.cjs');

      const a = 'a';

      exports.b = b.b;
      exports.a = a;
      ",
        "a.js": "export { b } from './b.js';

      const a = 'a';

      export { a };
      ",
        "b.cjs": "const b = 'b';

      exports.b = b;
      ",
        "b.js": "const b = 'b';

      export { b };
      ",
        "c.cjs": "var a = require('./a.cjs');

      const c = \`c\${a.a}\`;

      exports.c = c;
      ",
      }
    `)
  })
})
