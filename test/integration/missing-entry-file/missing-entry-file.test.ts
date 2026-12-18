import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - missing-entry-file', () => {
  const out = bunchee.once(__dirname)
  it('should work', async () => {
    const files = out.dist.files()
    expect(files).toEqual(['index.js'])

    const { stderr } = out
    expect(stderr).toContain(
      'The following exports are defined in package.json but missing source files:',
    )
    // missing ./foo and ./bar
    expect(stderr).toContain('⨯ ./foo')
    expect(stderr).toContain('⨯ ./bar')
    expect(stderr).not.toContain('⨯ ./index')
  })
})
