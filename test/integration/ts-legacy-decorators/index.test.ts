import { expect, test } from 'vitest'
import path from 'path'
import { pathToFileURL } from 'url'
import { runCli } from '../../testing-utils'

// With `experimentalDecorators`, decorators are TypeScript's own: a method
// decorator receives the prototype, the key and the descriptor, and parameter
// decorators are allowed. The standard ones would get (value, context).
test('compiles TypeScript experimental decorators', async () => {
  const { code, distDir } = await runCli({
    directory: __dirname,
    args: ['--no-dts'],
  })
  expect(code).toBe(0)
  const { calls } = await import(
    pathToFileURL(path.join(distDir, 'index.js')).href
  )
  expect(calls).toEqual(['method object handle object', 'param function 0'])
})
