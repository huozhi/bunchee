import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration bin/cts', () => {
  const out = bunchee.once(__dirname)
  it('should work with bin as .cts extension', async () => {
    expect(out).toHaveDistContent({
      'bin/index.cjs': '#!/usr/bin/env node',
    })
  })
})
