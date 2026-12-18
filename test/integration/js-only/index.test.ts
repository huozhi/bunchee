import { execFileSync } from 'child_process'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { createJob, existsFile } from '../../testing-utils'

const forbidTypeScript = path.resolve(
  __dirname,
  '../../testing-utils/forbid-typescript.mjs',
)

describe('integration - js-only', () => {
  const { job, distDir } = createJob({
    directory: __dirname,
    options: { execArgv: ['--import', forbidTypeScript] },
  })

  it('builds without loading or running TypeScript', async () => {
    expect(job.code).toBe(0)
    expect(await existsFile(`${distDir}/index.js`)).toBe(true)
  })

  it('the check fails when TypeScript is loaded', () => {
    expect(() =>
      execFileSync(
        process.execPath,
        ['--import', forbidTypeScript, '-e', "require('typescript')"],
        { cwd: __dirname, stdio: 'pipe' },
      ),
    ).toThrow(/TypeScript must not be loaded/)
  })
})
