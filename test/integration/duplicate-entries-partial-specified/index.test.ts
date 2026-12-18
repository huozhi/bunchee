import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration duplicate-entries-partial-specified', () => {
  const out = bunchee.once(__dirname)

  it('should not generate js types paths if not specified', async () => {
    expect(out.dist.files()).toEqual(['a.js', 'a.workerd.js'])
  })
})
