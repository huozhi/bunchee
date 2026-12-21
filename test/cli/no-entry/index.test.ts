import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli no-entry should work properly`, async () => {
  const out = await bunchee.run(__dirname)
  expect(
    // Says which file is missing.
    // For proper usage, please refer to the following link:
    // https://github.com/huozhi/bunchee#usage
    out.stderr.includes('"."  expected src/index.js'),
  ).toBe(true)
  expect(out.code).toBe(0)
})
