import { describe, expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

const WARNING = 'that package.json does not declare'

const pkg = (fields: object = {}) => ({
  name: 'undeclared-imports',
  type: 'module',
  exports: {
    types: './dist/index.d.ts',
    default: './dist/index.js',
  },
  ...fields,
})
const tsconfig = {
  compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
}

describe('integration undeclared-imports', () => {
  it('should warn about an undeclared package in the output', async () => {
    const out = await fixture({
      'package.json': pkg(),
      'src/index.js': `
        import { x } from 'missing-pkg/sub'
        export const a = x
        export const load = () => import('@scope/lazy/sub')
      `,
    }).build()
    expect(out.code).toBe(0)
    expect(out.stderr).toContain(`The build output imports packages ${WARNING}`)
    expect(out.stderr).toContain('missing-pkg from src/index.js')
    expect(out.stderr).toContain('@scope/lazy from src/index.js')
  })

  it('should warn about types from devDependencies', async () => {
    const out = await fixture({
      'package.json': pkg({
        devDependencies: { 'dev-types': '*' },
        dependencies: { '@types/declared': '*' },
      }),
      'tsconfig.json': tsconfig,
      'src/index.ts': `
        import type { A } from 'dev-types'
        import type { B } from 'declared'
        export type C = A | B
      `,
    }).build()
    expect(out.code).toBe(0)
    expect(out.stderr).toContain(
      `The type declarations import packages ${WARNING}`,
    )
    expect(out.stderr).toContain(
      'dev-types from src/index.ts (only in devDependencies)',
    )
    expect(out.stderr).not.toContain('  declared')
  })

  it('should accept declared, external and built-in imports', async () => {
    const out = await fixture({
      'package.json': pkg({
        dependencies: { dep: '*' },
        peerDependencies: { '@scope/peer': '*' },
        optionalDependencies: { optional: '*' },
      }),
      'src/index.js': `
        export * as a from 'dep/sub'
        export * as b from '@scope/peer'
        export * as c from 'optional'
        export * as d from 'host/api'
        export * as e from 'fs'
        export * as f from 'node:path'
        export * as h from 'bun:test'
      `,
    }).build({ args: ['--runtime', 'node', '--external', 'host'] })
    expect(out.code).toBe(0)
    expect(out.stderr).not.toContain(WARNING)
  })
})
