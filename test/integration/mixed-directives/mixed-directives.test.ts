import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - mixed-directives', () => {
  const out = bunchee.once(__dirname)
  it('should work with js only project', async () => {
    const fileContents = out.dist.contents()

    expect(fileContents).toMatchInlineSnapshot(`
      {
        "action-i76f4tu7.js": "'use server';
      async function action1() {
          return 'action1';
      }

      export { action1 as a };
      ",
        "client.d.ts": "import * as react_jsx_runtime from 'react/jsx-runtime';

      declare function Page(): react_jsx_runtime.JSX.Element;

      export { Page as default };
      ",
        "client.js": "'use client';
      import { jsx } from 'react/jsx-runtime';
      import { a as action1 } from './action-i76f4tu7.js';

      function Page() {
          return /*#__PURE__*/ jsx("button", {
              onClick: action1,
              children: "Action 1"
          });
      }

      export { Page as default };
      ",
        "inline.d.ts": "import * as react_jsx_runtime from 'react/jsx-runtime';

      declare function Page(): react_jsx_runtime.JSX.Element;

      export { Page as default };
      ",
        "inline.js": "import { jsx } from 'react/jsx-runtime';
      import ClientComponent from 'client-component';

      function Page() {
          async function inlineAction() {
              'use server';
              return 'inline-action';
          }
          return /*#__PURE__*/ jsx(ClientComponent, {
              action: inlineAction
          });
      }

      export { Page as default };
      ",
      }
    `)
  })
})
