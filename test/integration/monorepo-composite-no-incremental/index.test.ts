import { describe, expect, it } from 'vitest'
import { join } from 'path'
import { bunchee } from '../../testing-utils'

describe('integration monorepo-composite-no-incremental', () => {
  const out = bunchee.once(join(__dirname, 'packages', 'a'))
  it('should succeed the build', async () => {
    expect(out).toHaveDistFiles(['index.js', 'index.d.ts'])
  })
})
