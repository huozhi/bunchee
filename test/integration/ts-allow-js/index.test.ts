import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - ts-allow-js', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets', async () => {
    const distFiles = ['index.js', 'index.d.ts']
    expect(out).toHaveDistFiles(distFiles)
    expect(out).toHaveDistContent({
      'index.d.ts': 'declare function _default(): string;',
    })
  })
})
