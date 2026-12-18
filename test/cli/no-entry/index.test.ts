import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli no-entry should work properly`, async () => {
  const out = await bunchee.run(__dirname)
  expect(
    // The "src" directory does not contain any entry files.
    // For proper usage, please refer to the following link:
    // https://github.com/huozhi/bunchee#usage
    out.stderr.includes(
      'The "src" directory does not contain any entry files.',
    ),
  ).toBe(true)
  expect(out.code).toBe(0)
})
