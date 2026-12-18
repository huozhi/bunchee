import { describe, expect, it } from 'vitest'
import { readFile } from 'fs/promises'
import { bunchee } from '../../testing-utils'

describe('integration import fallback', () => {
  const out = bunchee.once(__dirname)

  it('should handle import fallback', async () => {
    const aEdgeLightFile = `${out.dist.dir}/a.edge-light.js`
    const content = await readFile(aEdgeLightFile, { encoding: 'utf-8' })
    expect(content).toMatch(/import '.\/b.js'/)
  })
})
