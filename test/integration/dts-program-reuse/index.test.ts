import { describe, expect, it } from 'vitest'
import {
  fixture,
  getFileContents,
  getFileNamesFromDirectory,
} from '../../testing-utils'

const fx = fixture(__dirname)
const PROFILE_PREFIX = 'BUNCHEE_PROFILE '

describe('integration - dts-program-reuse', () => {
  it('emits the declarations of every graph in one compiler run', async () => {
    const result = await fx.build({
      env: { PROFILE: '1' },
    })

    expect(result.stderr).toBe('')
    expect(result.code).toBe(0)

    const files = await getFileNamesFromDirectory(fx.distDir)
    const contents = await getFileContents(fx.distDir)
    expect(files).toEqual([
      '_shared.d.ts',
      '_shared.js',
      '_shared.mjs',
      'index.d.ts',
      'index.js',
      'index.mjs',
    ])
    expect(contents['_shared.d.ts']).toContain(`type Shared = {`)

    // Both declaration graphs read from one compiler run.
    const emitEvents = result.stdout
      .split('\n')
      .filter((line) => line.startsWith(PROFILE_PREFIX))
      .map((line) => JSON.parse(line.slice(PROFILE_PREFIX.length)))
      .filter((event) => event.phase === 'dts.emit')

    expect(emitEvents).toHaveLength(1)
  }, 120_000)
})
