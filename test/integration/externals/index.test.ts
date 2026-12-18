import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration externals', () => {
  const out = bunchee.once(__dirname)

  it('should handle externals', () => {
    expect(out).toHaveDistContent({
      'index.js': (content) =>
        /['"]peer-dep['"]/.test(content) &&
        /['"]peer-dep-meta['"]/.test(content),
    })
  })
})
