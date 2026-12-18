import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration - lint - missing-files-main', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })

  it('should warn on missing files', () => {
    const { stderr } = out
    expect(stderr).toContain('Missing files in package.json')
    expect(stderr).toContain('index.js')
  })
})
