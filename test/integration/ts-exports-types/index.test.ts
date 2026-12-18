import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - ts-exports-types', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets', async () => {
    const distFiles = ['index.mjs', 'index.cjs', 'index.d.ts']
    expect(out).toHaveDistFiles(distFiles)
  })
})
