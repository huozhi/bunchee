import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration shared-module', () => {
  const out = bunchee.once(__dirname)

  it('should split all shared module into different chunks', async () => {
    const jsFiles = out.dist.files()
    expect(jsFiles).toEqual([
      '_internal/util-a.d.ts',
      '_internal/util-a.js',
      '_internal/util-b.d.ts',
      '_internal/util-b.js',
      'export-a.js',
      'export-b.js',
      'export-c.js',
      'private/_nested/util-c.d.ts',
      'private/_nested/util-c.js',
    ])

    expect(out).toHaveDistContent({
      'export-a.js': `'./_internal/util-a.js'`,
      'export-b.js': `'./_internal/util-b.js'`,
      'export-c.js': `'./private/_nested/util-c.js'`,
    })
  })
})
