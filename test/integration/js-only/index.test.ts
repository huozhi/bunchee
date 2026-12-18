import { execFileSync } from 'child_process'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

const forbidTypeScript = path.resolve(
  __dirname,
  '../../testing-utils/forbid-typescript.mjs',
)

describe('integration - js-only', () => {
  const out = bunchee.once(__dirname, {
    execArgv: ['--import', forbidTypeScript],
  })

  it('builds without loading or running TypeScript', () => {
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['index.js'])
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
