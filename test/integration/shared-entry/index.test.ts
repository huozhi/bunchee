import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration shared-entry', () => {
  const out = bunchee.once(__dirname)

  it('should split shared module into one chunk layer', async () => {
    expect(out).toHaveDistFiles([
      'index.js',
      'index.mjs',
      'shared.js',
      'shared.mjs',
    ])

    // ESM bundle imports from <pkg/export>
    const indexEsm = out.dist.read('index.mjs')
    expect(indexEsm).toContain(`'./shared.mjs'`)
    expect(indexEsm).toContain('index-export')
    expect(indexEsm).not.toMatch(/['"]\.\/shared['"]/)
    expect(indexEsm).not.toContain('shared-export')

    // CJS bundle imports from <pkg/export>
    const indexCjs = out.dist.read('index.js')
    expect(indexCjs).toContain(`require('./shared.js')`)
    expect(indexCjs).toContain('index-export')
    expect(indexCjs).not.toMatch(/['"]\.\/shared['"]/)

    // shared entry contains its own content
    const sharedEsm = out.dist.read('shared.mjs')
    expect(sharedEsm).toContain('shared-export')

    // shared entry contains its own content
    const sharedCjs = out.dist.read('shared.js')
    expect(sharedCjs).toContain('shared-export')
  })
})
