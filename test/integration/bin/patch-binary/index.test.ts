import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration bin/patch-binary', () => {
  const out = bunchee.once(__dirname)
  it('should patch binary directive', async () => {
    const distFiles = ['bin.js']
    expect(out).toHaveDistFiles(distFiles)
    expect(out).toHaveDistContent({
      'bin.js': "#!/usr/bin/env node\nconsole.log('Hello, world!');",
    })
  })
})
