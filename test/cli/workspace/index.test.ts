import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('cli', () => {
  it(`cli workspace should work properly`, async () => {
    const out = await bunchee.run(__dirname, { args: ['./index.ts'] })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['index.mjs'])
    // CLI does not generate declaration files
    expect(out.dist.exists('index.d.mts')).toBe(false)
  })
})
