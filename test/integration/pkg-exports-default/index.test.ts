import { describe, expect, it } from 'vitest'
import { promises as fsp } from 'fs'
import { join } from 'path'
import { bunchee } from '../../testing-utils'

describe('integration pkg-exports-default', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets with js', async () => {
    const distFiles = ['index.cjs', 'index.mjs']
    expect(out).toHaveDistFiles(distFiles)
    const cjsFile = await fsp.readFile(join(out.dist.dir, 'index.cjs'), {
      encoding: 'utf-8',
    })
    expect(cjsFile).toContain(
      `function _interopDefault (e) { return e && e.__esModule ? e : { default: e }; }`,
    )
    expect(cjsFile).toContain(
      `Object.defineProperty(exports, '__esModule', { value: true });`,
    )
  })
})
