import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration ts-dual-package-type-cjs', () => {
  const out = bunchee.once(__dirname)

  it('should ensure generated assets', async () => {
    expect(out).toHaveDistFiles(['index.js', 'index.mjs'])
  })
})
