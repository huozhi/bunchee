import { expect, describe, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - sourcemap-dts', () => {
  const out = bunchee.once(__dirname, { args: ['--sourcemap'] })
  it('should not generate sourcemap for types', async () => {
    const files = out.dist.files()
    expect(files).toEqual(['index.d.ts', 'index.js', 'index.js.map'])
  })
})
