import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration basic-jsx', () => {
  const out = bunchee.once(__dirname)
  it('should work with basic JSX format', async () => {
    const { stdout, stderr } = out
    expect(stderr + stdout).not.toContain('(swc plugin)')
    expect(out).toHaveDistFiles(['index.js', 'index.mjs'])
  })
})
