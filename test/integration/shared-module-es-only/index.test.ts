import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration shared-module-es-only', () => {
  const out = bunchee.once(__dirname)

  it('should only emit esm files for private shared modules used by esm exports', async () => {
    const files = out.dist.files()
    expect(files).toEqual([
      '_shared.d.ts',
      '_shared.js',
      'index.d.ts',
      'index.js',
    ])
  })
})
