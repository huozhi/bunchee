import path from 'path'
import { describe, expect, it } from 'vitest'
import { getFileContents, removeDirectory } from '../../testing-utils'
import { executeBunchee } from '../../testing-utils/shared'
import { copyFixture } from '../../testing-utils/fixture'

// Four entries at different depths whose declarations reference each other. A
// reference to another entry has to be relative to the importing chunk —
// `../mid/index.js` from `top/`, but `../../mid/index.js` from `nest/deep/`.
// Built in a copy, so the build cannot touch the checked-in fixture.
const dir = copyFixture(__dirname)
const distDir = path.join(dir, 'dist')

async function build() {
  await removeDirectory(distDir)
  const result = await executeBunchee(['--cwd', dir], {})
  expect(result.stderr).toBe('')
  expect(result.code).toBe(0)
  return await getFileContents(distDir)
}

describe('integration - merge-entries-shards', () => {
  it('should resolve cross-entry type references relative to each entry', async () => {
    const contents = await build()

    // A specifier is posix on every platform.
    for (const [file, content] of Object.entries(contents)) {
      if (file.endsWith('.d.ts')) expect(content).not.toMatch(/from '[^']*\\/)
    }

    expect(contents['top/index.d.ts']).toContain(`from '../mid/index.js'`)
    expect(contents['nest/deep/index.d.ts']).toContain(
      `from '../../mid/index.js'`,
    )
  }, 120_000)
})
