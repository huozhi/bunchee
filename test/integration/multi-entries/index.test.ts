import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - multi-entries', () => {
  const out = bunchee.once(__dirname)
  it('should contain files', async () => {
    expect(out).toHaveDistContent({
      'index.js': /'index'/,
      'shared/index.mjs': /'shared'/,
      'shared/edge-light.mjs': /'shared.edge-light'/,
      'server/edge.mjs': /'server.edge-light'/,
      'server/react-server.mjs': /'server.react-server'/,
      // types
      'server/index.d.ts': `export { Client } from '../client/index.js';\nexport { Shared } from '../shared/index.js';`,
      'client/index.d.ts': `export { Shared } from '../shared/index.js'`,
    })

    const files = out.dist.files()

    expect(files).toMatchInlineSnapshot(`
      [
        "client/index.cjs",
        "client/index.d.ts",
        "client/index.mjs",
        "index.d.ts",
        "index.js",
        "lite.js",
        "server/edge.mjs",
        "server/index.d.ts",
        "server/index.mjs",
        "server/react-server.mjs",
        "shared/edge-light.mjs",
        "shared/index.cjs",
        "shared/index.d.ts",
        "shared/index.mjs",
      ]
    `)
  })
})
