import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

/** A package.json that lists `@swc/types` in `field`. */
const packageJson = (field: 'dependencies' | 'devDependencies') => ({
  'package.json': {
    name: 'prepare-ts-with-pkg-json',
    [field]: { '@swc/types': '*' },
  },
})

describe('cli', () => {
  it(`cli dts-bundle option should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['./base.ts', '-o', 'dist/base.js', '--dts-bundle'],
      files: packageJson('devDependencies'),
    })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({ 'base.d.ts': 'type ParserConfig =' })
  })

  it(`cli dts-bundle option should not bundle dts without dts-bundle`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['./base.ts', '-o', 'dist/base.js'],
      files: packageJson('devDependencies'),
    })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({ 'base.d.ts': "from '@swc/types';" })
  })

  it(`cli dts-bundle option should not bundle dts from dependencies`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['./base.ts', '-o', 'dist/base.js'],
      files: packageJson('dependencies'),
    })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({ 'base.d.ts': "from '@swc/types';" })
  })
})
