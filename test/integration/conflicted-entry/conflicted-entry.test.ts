import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - conflicted-entry', () => {
  const out = bunchee.once(__dirname)
  it('should error on conflicted entries', async () => {
    const { code, stderr } = out
    expect(code).toBe(1)
    expect(stderr).toContain('Conflicted entry files found for entries: ./foo')
  })
})
