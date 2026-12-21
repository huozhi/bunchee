import { describe, expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

const base = {
  'package.json': {
    name: 'error-output',
    type: 'module',
    exports: { types: './dist/index.d.ts', default: './dist/index.js' },
  },
  'tsconfig.json': {
    compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
  },
}

async function failingBuild(files: Record<string, string>) {
  const { code, stderr } = await fixture({ ...base, ...files }).build()
  expect(code).toBe(1)
  // Printed once, without the stack or the fields of rollup's error.
  expect(stderr.split('⨯')).toHaveLength(2)
  expect(stderr).not.toMatch(/^\s+at /m)
  expect(stderr).not.toContain('watchFiles')
  expect(stderr).not.toContain('$1')
  return stderr
}

describe('integration error-output', () => {
  it('should show where a missing export is imported', async () => {
    const stderr = await failingBuild({
      'src/index.ts': `import { nope } from './b'\nexport const a = nope\n`,
      'src/b.ts': `export const b = 1\n`,
    })
    expect(stderr).toContain('⨯ "nope" is not exported by')
    expect(stderr).toMatch(/src[\\/]index\.ts:1:10\n/)
    expect(stderr).toContain(`1: import { nope } from './b'\n            ^\n`)
  })

  it('should show the source of a missing type, not its stand-in', async () => {
    const stderr = await failingBuild({
      'src/index.ts': `import type { Nope } from './b'\nexport type A = Nope\n`,
      'src/b.ts': `export const b = 1\n`,
    })
    expect(stderr).toMatch(/src[\\/]index\.ts:1:15\n/)
    expect(stderr).toContain(`1: import type { Nope } from './b'`)
    expect(stderr).not.toContain('__dts__')
  })

  it('should show an import that does not resolve', async () => {
    const stderr = await failingBuild({
      'src/index.ts': `import { x } from './nope'\nexport const a = x\n`,
    })
    expect(stderr).toContain('⨯ Could not resolve "./nope"')
    expect(stderr).toContain(`1: import { x } from './nope'`)
  })

  it('should show a syntax error', async () => {
    const stderr = await failingBuild({
      'src/index.ts': `export const b = {\n  c: ,\n}\n`,
    })
    expect(stderr).toContain('Expression expected')
    expect(stderr).not.toContain('Caused by')
  })

  it('should explain that CSS modules are not supported', async () => {
    const stderr = await failingBuild({
      'src/index.ts': `import s from './a.module.css'\nexport const a = s.foo\n`,
      'src/a.module.css': `.foo { color: red }\n`,
    })
    expect(stderr).toContain('CSS modules are not supported')
  })
})
