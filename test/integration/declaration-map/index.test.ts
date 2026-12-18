import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - declaration-map', () => {
  const out = bunchee.once(__dirname)
  it('should generate sourcemap for types declaration', async () => {
    const files = out.dist.files()
    expect(files).toEqual(['index.d.ts', 'index.d.ts.map', 'index.js'])
  })
})
