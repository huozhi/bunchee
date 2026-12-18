import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('browserslist', () => {
  const out = bunchee.once(__dirname)
  it('should work with basic JSX format', async () => {
    expect(out).toHaveDistContent({
      'index.js': `_class_private_field_loose_key`,
    })
  })
})
