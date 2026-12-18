import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration edge-variable', () => {
  const out = bunchee.once(__dirname)
  it('should work with edge export condition', async () => {
    expect(out).toHaveDistContent({
      'index.js': /typeof EdgeRuntime/,
      'index.edge.js': /const variable = \"string\"/, // typeof "edge-runtime"
    })
  })
})
