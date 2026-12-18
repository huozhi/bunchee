import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration nested-exports', () => {
  const out = bunchee.once(__dirname)

  it('should work with nested path in exports', async () => {
    expect(out).toHaveDistContent({
      'foo/bar.js': "'foo.bar'",
    })
  })
})
