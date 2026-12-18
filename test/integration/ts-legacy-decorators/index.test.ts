import { expect, test } from 'vitest'
import path from 'path'
import { pathToFileURL } from 'url'
import { bunchee } from '../../testing-utils'

// With `experimentalDecorators`, decorators are TypeScript's own: a method
// decorator receives the prototype, the key and the descriptor, and parameter
// decorators are allowed. The standard ones would get (value, context).
test('compiles TypeScript experimental decorators', async () => {
  const out = await bunchee.run(__dirname, { args: ['--no-dts'] })
  expect(out.code).toBe(0)
  const { calls } = await import(
    pathToFileURL(path.join(out.dist.dir, 'index.js')).href
  )
  expect(calls).toEqual(['method object handle object', 'param function 0'])
})
