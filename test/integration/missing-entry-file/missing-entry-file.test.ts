import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - missing-entry-file', () => {
  const out = bunchee.once(__dirname)
  it('should work', async () => {
    const files = out.dist.files()
    expect(files).toEqual(['index.js'])

    const { stderr } = out
    expect(stderr).toContain(
      'These exports in package.json are not built, as they have no source file:',
    )
    // missing ./foo and ./bar
    expect(stderr).toContain('"./foo"  expected src/foo.js')
    expect(stderr).toContain('"./bar"  expected src/bar.js')
    expect(stderr).not.toContain('"."')
  })
})
