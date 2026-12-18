import { describe, expect, it } from 'vitest'
import { bunchee, getChunkFileNamesFromLog } from '../../testing-utils'

describe('integration multi-types', () => {
  const out = bunchee.once(__dirname)

  it('should contain files', async () => {
    const { stdout } = out
    const contentsRegex = {
      'index.js': /'index'/,
      // types
      'index.d.ts': `declare const index`,
      'index.d.mts': `declare const index`,
      'index.d.cts': `declare const index`,
    }

    expect(out).toHaveDistContent(contentsRegex)

    const log = `\
      dist/index.cjs
      dist/index.js
      dist/index.mjs
      dist/index.d.mts
      dist/index.d.cts
    `

    const rawStdout = stdout
    getChunkFileNamesFromLog(log).forEach((chunk: string) => {
      expect(rawStdout).toContain(chunk)
    })
  })
})
