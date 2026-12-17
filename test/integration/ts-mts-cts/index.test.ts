import { expect, test } from 'vitest'
import { createRequire } from 'module'
import path from 'path'
import { pathToFileURL } from 'url'
import { runCli } from '../../testing-utils'

// `.mts` and `.cts` sources are TypeScript like `.ts` ones.
test('compiles TypeScript in .mts and .cts sources', async () => {
  const { code, stderr, distDir } = await runCli({
    directory: __dirname,
    args: ['--no-dts'],
  })
  expect(stderr).not.toMatch(/Error/)
  expect(code).toBe(0)
  const require = createRequire(import.meta.url)
  expect(require(path.join(distDir, 'index.cjs')).value).toBe(42)
  expect(
    (await import(pathToFileURL(path.join(distDir, 'index.mjs')).href)).value,
  ).toBe(42)
})
