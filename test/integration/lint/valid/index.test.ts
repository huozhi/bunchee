import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration lint valid package', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })

  it('exits successfully', () => {
    expect(out.code).toBe(0)
    expect(out.stderr).not.toContain('issues found')
  })
})
