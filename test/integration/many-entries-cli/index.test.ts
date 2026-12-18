import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

// Nine entries, and the `.` export has no src/index.ts behind it — it exists
// only because an entry file is passed on the command line. The CLI entry goes
// through the same merged graphs as everything else.

async function build() {
  const result = await bunchee.run(__dirname, {
    args: ['./src/custom-entry.ts'],
  })
  expect(result.stderr).toBe('')
  expect(result.code).toBe(0)
  return {
    result,
    // The size table is colorized whenever picocolors thinks the terminal
    // supports it, which includes any environment setting CI.
    stdout: result.stdout,
  }
}

describe('integration - many-entries-cli', () => {
  it('should build the entry file passed on the command line', async () => {
    const { result, stdout } = await build()

    // JS and declarations each go to their own output.
    expect(result).toHaveDistContent({
      'index.js': /^export \{/m,
      'index.d.ts': /^declare /m,
    })
    // The `.` export is reported, not dropped on the floor.
    expect(stdout).toMatch(/^\.\s+dist\/index\.js/m)
  }, 120_000)
})
