import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli es2020-target should work properly`, async () => {
  const out = await bunchee.run(__dirname, {
    args: ['es2020.ts', '--target', 'es2020', '-o', 'dist/es2020.js'],
  })
  expect(out).toSucceed()
  const content = out.dist.read('es2020.js')
  expect(content).toContain(`...globalThis`)
  expect(content).toContain(`setTimeout?.apply?.bind`)
  expect(content).toContain(`async function`)
  expect(content).toContain(`class A`)
})
