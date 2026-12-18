import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli cjs-relative-imports should work properly`, async () => {
  const out = await bunchee.run(__dirname, {
    args: ['index.js', '-o', 'dist/index.js'],
  })
  expect(out).toSucceed()
  expect(out).toHaveDistContent({ 'index.js': 'dot-js-dep' })
  expect(out).toHaveDistContent({ 'index.js': 'dot-cjs-dep' })
})
