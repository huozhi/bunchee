import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - shared-module-special-condition', () => {
  const out = bunchee.once(__dirname)
  it('should work', async () => {
    const contents = out.dist.contents()
    const files = [
      'index.development.js',
      'index.production.js',
      'index.browser.js',
    ]
    files.forEach((file) => {
      expect(contents[file]).toContain('./_util.js')
      expect(contents[file]).not.toContain('./_util.ts')
    })
  })
})
