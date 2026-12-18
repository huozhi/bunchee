import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration shared-module', () => {
  const out = bunchee.once(__dirname)
  it('should split shared module into one chunk layer', async () => {
    expect(out).toHaveDistContent({
      'index.js': `const dep = 'polyfill-dep'`,
    })
  })
})
