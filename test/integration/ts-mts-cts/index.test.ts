import { expect, test } from 'vitest'
import { createRequire } from 'module'
import path from 'path'
import { pathToFileURL } from 'url'
import { bunchee } from '../../testing-utils'

// `.mts` and `.cts` sources are TypeScript like `.ts` ones.
test('compiles TypeScript in .mts and .cts sources', async () => {
  const out = await bunchee.run(__dirname, { args: ['--no-dts'] })
  expect(out.stderr).not.toMatch(/Error/)
  expect(out.code).toBe(0)
  const require = createRequire(import.meta.url)
  expect(require(path.join(out.dist.dir, 'index.cjs')).value).toBe(42)
  expect(
    (await import(pathToFileURL(path.join(out.dist.dir, 'index.mjs')).href))
      .value,
  ).toBe(42)
})
