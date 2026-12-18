import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'
const out = bunchee.once(__dirname, { args: ['--unbundle'] })
test('a commonjs package uses .mjs and .d.mts for its ESM modules', async () => {
  expect(out.code).toBe(0)
  const files = out.dist.contents()
  expect(files['index.mjs']).toContain("'./utils/create.mjs'")
  expect(files['index.js']).toContain("'./utils/create.js'")
  expect(files['index.d.mts']).toContain("'./utils/create.mjs'")
  expect(files['utils/create.d.mts']).toContain("'./types.mjs'")
  expect(files['utils/create.d.ts']).toContain("'./types.js'")
})
