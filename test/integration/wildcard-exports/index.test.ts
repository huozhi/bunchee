import { describe, expect, it } from 'vitest'
import { promises as fsp } from 'fs'
import { join } from 'path'
import { bunchee } from '../../testing-utils'

describe('integration wildcard-exports', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets for wildcard exports', async () => {
    const distFiles = ['index.js', 'features/foo.js', 'features/bar.js']
    expect(out).toHaveDistFiles(distFiles)

    const fooFile = await fsp.readFile(join(out.dist.dir, 'features/foo.js'), {
      encoding: 'utf-8',
    })
    expect(fooFile).toContain('foo feature')

    const barFile = await fsp.readFile(join(out.dist.dir, 'features/bar.js'), {
      encoding: 'utf-8',
    })
    expect(barFile).toContain('bar feature')
  })
})
