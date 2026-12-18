import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - <name>', () => {
  const out = bunchee.once(__dirname)

  it('should work', () => {
    expect(out).toSucceed()
    expect(out.dist.files()).toEqual([])
  })
})
