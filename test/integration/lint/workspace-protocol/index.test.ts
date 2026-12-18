import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration lint workspace-protocol', () => {
  const out = bunchee.once(__dirname, { args: ['lint'] })

  it('should warn that workspace: range will publish unrewritten', () => {
    const { stderr } = out
    expect(stderr).toContain('workspace: protocol')
    expect(stderr).toContain('"dependencies.foo"')
  })
})
