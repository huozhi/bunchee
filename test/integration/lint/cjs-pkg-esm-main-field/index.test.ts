import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration cjs-pkg-esm-main-field', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })
  it('should warn if main field with .mjs extension in CJS package', async () => {
    const { stderr } = out
    expect(stderr).toContain(
      'Cannot export `main` field with .mjs extension in CJS package, only .js extension is allowed',
    )
  })
})
