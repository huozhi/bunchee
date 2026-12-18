import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - tsconfig-override', () => {
  const out = bunchee.once(__dirname)
  it('should not generate js types paths if not specified', async () => {
    expect(out).toHaveDistContent({
      'subpath/nested.js': 'subpath/nested',
      'subpath/nested.cjs': 'subpath/nested',
    })
    // No types files should be generated
    expect(out.dist.files()).toEqual([
      'subpath/nested.cjs',
      'subpath/nested.js',
    ])
  })
})
