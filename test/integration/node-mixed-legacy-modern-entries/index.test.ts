import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('node-mixed-legacy-modern-entries', () => {
  const out = bunchee.once(__dirname)

  it('should deduplicate entries', async () => {
    const { stdout } = out
    const distFiles = ['index.js', 'index.mjs', 'index.d.ts', 'index.d.mts']
    expect(out).toHaveDistFiles(distFiles)
    for (const filename of distFiles) {
      // only contain file name once
      expect(stdout.split(filename).length).toBe(2)
    }
  })
})
