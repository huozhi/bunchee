import { expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

it('should fail when the entry file does not exist', async () => {
  for (const pkg of [{}, { exports: './dist/index.js' }]) {
    const fx = fixture({ 'package.json': pkg, 'src/index.js': '' })
    const { code, stderr } = await fx.build({ args: ['src/nope.js'] })
    expect(stderr).toMatch(/Entry file ".*nope\.js" does not exist/)
    expect(code).toBe(1)
  }
})

it('should build JavaScript for a package that only declares types', async () => {
  const fx = fixture({
    'package.json': { types: './dist/index.d.ts' },
    'tsconfig.json': {},
    'src/index.ts': 'export const a = 1',
  })
  const { code } = await fx.build({ args: ['src/index.ts'] })
  expect(code).toBe(0)
  expect(fx.files().sort()).toEqual(['index.d.ts', 'index.js'])
})

it('should print the usage instead of building with -h', async () => {
  const fx = fixture({
    'package.json': { exports: './dist/index.js' },
    'src/index.js': 'export const a = 1',
  })
  const { code, stdout } = await fx.build({ args: ['-h'] })
  expect(code).toBe(0)
  expect(stdout).toContain('--minify')
  expect(fx.exists('dist')).toBe(false)
})
