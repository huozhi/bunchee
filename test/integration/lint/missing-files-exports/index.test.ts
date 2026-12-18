import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration - lint - missing-files-exports', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })

  it('should warn on missing files', async () => {
    const { stderr } = out
    expect(stderr).toContain('Missing files in package.json')
    expect(stderr).toContain('foo/index.js')
  })
})
