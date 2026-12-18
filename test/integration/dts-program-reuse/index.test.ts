import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  getFileContents,
  getFileNamesFromDirectory,
  removeDirectory,
} from '../../testing-utils'
import { executeBunchee } from '../../testing-utils/shared'
import { copyFixture } from '../../testing-utils/fixture'

// Built in a copy, so the build cannot touch the checked-in fixture.
const dir = copyFixture(__dirname)
const distDir = path.join(dir, 'dist')
const PROFILE_PREFIX = 'BUNCHEE_PROFILE '

describe('integration - dts-program-reuse', () => {
  it('emits the declarations of every graph in one compiler run', async () => {
    await removeDirectory(distDir)
    const result = await executeBunchee(['--cwd', dir], {
      env: { PROFILE: '1' },
    })

    expect(result.stderr).toBe('')
    expect(result.code).toBe(0)

    const files = await getFileNamesFromDirectory(distDir)
    const contents = await getFileContents(distDir)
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
