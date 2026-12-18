import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration pkg-exports-js', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets with js', async () => {
    const distFiles = ['index.cjs', 'index.mjs', 'index.esm.js']
    expect(out).toHaveDistFiles(distFiles)
  })
})
