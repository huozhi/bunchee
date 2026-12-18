import { describe, expect, it } from 'vitest'
import { promises as fsp } from 'fs'
import { bunchee } from '../../testing-utils'

describe('integration server-components-same-layer', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets for each exports', async () => {
    const distFiles = await fsp.readdir(out.dist.dir)
    const clientChunkFiles = distFiles.filter((f) =>
      f.includes('client-client-'),
    )
    expect(clientChunkFiles.length).toBe(0)

    // index doesn't have "use client" directive
    const indexCjs = out.dist.read('index.cjs')
    const indexEsm = out.dist.read('index.js')
    expect(indexCjs).toContain('use client')
    expect(indexEsm).toContain('use client')
  })
})
