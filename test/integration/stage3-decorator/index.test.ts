import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration stage3-decorator', () => {
  const out = bunchee.once(__dirname)

  it('should build success when enable decorator', () => {
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['index.js', 'index.d.ts'])
    expect(out.stdout).toContain('dist/index.d.ts')
    expect(out.stdout).toContain('dist/index.js')
  })
})
