import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration shared-module-ts-esm', () => {
  const out = bunchee.once(__dirname)

  it('should contain correct type file path of shared chunks', async () => {
    const files = out.dist.files()
    expect(files).toEqual([
      '_util.d.mts',
      '_util.d.ts',
      '_util.js',
      '_util.mjs',
      'cjs/index.d.ts',
      'cjs/index.js',
      'es/index.d.mts',
      'es/index.mjs',
    ])
  })
})
