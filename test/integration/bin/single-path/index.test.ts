import { describe, expect, it } from 'vitest'
import { bunchee, isWindows } from '../../../testing-utils'

describe('integration bin/single-path', () => {
  // TODO: handle the transform error on windows
  if (isWindows) {
    it('skip test on windows', () => {})
    return
  }
  const out = bunchee.once(__dirname)
  it('should work with bin as single path', async () => {
    const distFiles = ['bin.js']
    expect(out).toHaveDistFiles(distFiles)
    expect(out).toHaveDistContent({
      'bin.js': /console.log\('Hello, world!'\)/,
    })
  })
})
