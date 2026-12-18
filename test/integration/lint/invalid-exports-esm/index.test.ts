import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration invalid-exports-esm', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })

  it('should warn on invalid exports as ESM', async () => {
    const { stderr } = out
    expect(stderr).not.toContain('Missing package name')
    expect(stderr).toContain(
      'Cannot export `require` field with .js or .mjs extension in ESM package, only .cjs extensions are allowed',
    )
    expect(stderr).toContain('./dist/index.js')
    expect(stderr).toContain(
      'Cannot export `import` field with .cjs extension in ESM package, only .js and .mjs extensions are allowed',
    )
    expect(stderr).toContain('./dist/foo.cjs')
  })
})
