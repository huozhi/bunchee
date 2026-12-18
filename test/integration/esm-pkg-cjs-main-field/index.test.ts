import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration esm-pkg-cjs-main-field', () => {
  const out = bunchee.once(__dirname)

  it('should work with ESM package with CJS main field ', async () => {
    const distFiles = ['index.cjs', 'index.mjs']
    expect(out).toHaveDistFiles(distFiles)
  })
})
