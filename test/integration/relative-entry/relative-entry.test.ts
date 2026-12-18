import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration relative-entry', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets for each exports', async () => {
    expect(out).toHaveDistContent({
      'index.js': `from './relative.js'`,
    })
  })
})
