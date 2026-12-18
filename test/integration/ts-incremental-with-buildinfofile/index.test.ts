import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - ts-incremental-with-buildinfofile', () => {
  const out = bunchee.once(__dirname)
  it('should generate proper assets', async () => {
    const distFiles = ['index.js', 'index.d.ts']
    expect(out).toHaveDistFiles(distFiles)
    expect(out).toHaveDistContent({
      // TypeScript 7 declares the arrow function as a function.
      'index.d.ts':
        /declare (const _default: \(\) => string|function _default\(\): string);/,
    })

    expect(out.dist.exists('.tsbuildinfo')).toBe(false)
  })
})
