import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('cli', () => {
  it(`cli dts should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['./input.ts', '-o', 'dist/output.js'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['output.js', 'output.d.ts'])
  })
})
