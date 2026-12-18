import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration esm-shims', () => {
  const out = bunchee.once(__dirname)

  it('should work with ESM shims', async () => {
    expect(out).toHaveDistContent({
      'filename.mjs': /fileURLToPath\(import\.meta\.url\)/,
      'dirname.mjs': /dirname\(__filename(?:\$\d+)?\)/,
      'custom-require.mjs': (code) => !code.includes('createRequire'),
      'require.js': /require\(/,
      'filename.js': /__filename/,
      'dirname.js': /__dirname/,
      'custom-require.js': (code) => !code.includes('createRequire'),
    })

    const requireShim = out.dist.read('require.mjs')
    expect(requireShim).not.toContain('createRequire')
    expect(requireShim).toContain('function getRequireModule')
    expect(requireShim).toContain('import.meta.url')
  })
})
