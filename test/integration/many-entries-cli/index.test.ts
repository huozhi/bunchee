import { describe, expect, it } from 'vitest'
import {
  fixture,
  getFileNamesFromDirectory,
  stripANSIColor,
} from '../../testing-utils'

// Nine entries, and the `.` export has no src/index.ts behind it — it exists
// only because an entry file is passed on the command line. The CLI entry goes
// through the same merged graphs as everything else.
const fx = fixture(__dirname)

async function build() {
  const result = await fx.build({ args: ['./src/custom-entry.ts'] })
  expect(result.stderr).toBe('')
  expect(result.code).toBe(0)
  return {
    files: await getFileNamesFromDirectory(fx.distDir),
    // The size table is colorized whenever picocolors thinks the terminal
    // supports it, which includes any environment setting CI.
    stdout: stripANSIColor(result.stdout),
  }
}

describe('integration - many-entries-cli', () => {
  it('should build the entry file passed on the command line', async () => {
    const { files, stdout } = await build()

    expect(files).toContain('index.d.ts')
    // The `.` export is reported, not dropped on the floor.
    expect(stdout).toMatch(/^\.\s+dist\/index\.d\.ts/m)
  }, 120_000)
})
