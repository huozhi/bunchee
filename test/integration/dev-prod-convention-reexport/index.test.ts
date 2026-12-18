import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration dev-prod-convention-reexport', () => {
  const out = bunchee.once(__dirname)

  it('should work with dev and prod optimize conditions', async () => {
    expect(out).toHaveDistContent({
      // index export
      'index.dev.js': /core.dev.js/,
      'index.dev.mjs': /core.dev.mjs/,
      'index.prod.js': /core.prod.js/,
      'index.prod.mjs': /core.prod.mjs/,
      'index.js': /core.js/,
      'index.mjs': /core.mjs/,
    })
  })
})
