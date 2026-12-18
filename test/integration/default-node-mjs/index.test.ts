import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration default-node-mjs', () => {
  const out = bunchee.once(__dirname)

  it('should work with .mjs extension', () => {
    expect(out).toHaveDistContent({ 'index.node.mjs': 'export {' })
    expect(out.dist.read('index.node.mjs')).not.toContain('exports')
  })
})
