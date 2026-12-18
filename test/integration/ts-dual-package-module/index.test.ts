import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration ts-dual-package-module', () => {
  const out = bunchee.once(__dirname)

  it('should ensure generated assets', async () => {
    const distFiles = ['index.js', 'index.cjs']
    expect(out).toHaveDistFiles(distFiles)
  })
})
