import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli no-dts option should work properly`, async () => {
  const out = await bunchee.run(__dirname, {
    args: ['./base.ts', '-o', 'dist/base.js', '--no-dts'],
  })
  expect(out).toSucceed()
  expect(out).toHaveDistFiles(['base.js'])
  expect(out.dist.exists('base.d.ts')).toBe(false)
})
