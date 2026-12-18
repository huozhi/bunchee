import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration bin-shared-module-esm', () => {
  const out = bunchee.once(__dirname)

  it('should only emit esm files for private shared modules used by esm bins', async () => {
    const files = out.dist.files()
    expect(files).toEqual([
      '_cli.d.ts',
      '_cli.js',
      'bin/check.js',
      'bin/run.js',
    ])
  })
})
