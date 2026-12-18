import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration multi-exports', () => {
  const out = bunchee.once(__dirname)
  it('should work with multi exports condition', async () => {
    const contents = out.dist.contents()
    expect(contents).toMatchInlineSnapshot(`
      {
        "cjs/index.d.cts": "import { Foo } from '../../foo/cjs/index.cjs';

      declare const index = "index";
      declare const fooIndex = "foo";
      type FooIndex = Foo;

      export { fooIndex, index };
      export type { FooIndex };
      ",
        "cjs/index.js": "var foo = require('../../foo/cjs/index.js');

      const index = 'index';
      const fooIndex = foo.foo;

      exports.fooIndex = fooIndex;
      exports.index = index;
      ",
        "es/index.d.mts": "import { Foo } from '../../foo/es/index.mjs';

      declare const index = "index";
      declare const fooIndex = "foo";
      type FooIndex = Foo;

      export { fooIndex, index };
      export type { FooIndex };
      ",
        "es/index.mjs": "import { foo } from '../../foo/es/index.mjs';

      const index = 'index';
      const fooIndex = foo;

      export { fooIndex, index };
      ",
        "types/types.d.ts": "type SharedType = {
          value: string;
      };

      export type { SharedType };
      ",
        "types/types.js": "
      ",
      }
    `)
  })
})
