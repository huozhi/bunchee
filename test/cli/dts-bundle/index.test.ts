import { describe, expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

/** The fixture, with a package.json that lists `@swc/types` as `field`. */
function withSwcTypesIn(field: 'dependencies' | 'devDependencies') {
  const fx = fixture(__dirname)
  fx.write('package.json', {
    name: 'prepare-ts-with-pkg-json',
    [field]: { '@swc/types': '*' },
  })
  return fx
}

describe('cli', () => {
  it(`cli dts-bundle option should work properly`, async () => {
    const fx = withSwcTypesIn('devDependencies')
    const { code } = await fx.build({
      args: ['./base.ts', '-o', 'dist/base.js', '--dts-bundle'],
    })
    expect(fx.read('dist/base.d.ts')).toContain('type ParserConfig =')
    expect(code).toBe(0)
  })

  it(`cli dts-bundle option should not bundle dts without dts-bundle`, async () => {
    const fx = withSwcTypesIn('devDependencies')
    const { code } = await fx.build({
      args: ['./base.ts', '-o', 'dist/base.js'],
    })
    expect(fx.read('dist/base.d.ts')).toContain("from '@swc/types';")
    expect(code).toBe(0)
  })

  it(`cli dts-bundle option should not bundle dts from dependencies`, async () => {
    const fx = withSwcTypesIn('dependencies')
    const { code } = await fx.build({
      args: ['./base.ts', '-o', 'dist/base.js'],
    })
    expect(fx.read('dist/base.d.ts')).toContain("from '@swc/types';")
    expect(code).toBe(0)
  })
})
