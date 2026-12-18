import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test('cli - output-in-watch', async () => {
  const out = await bunchee.run(__dirname, {
    args: ['hello.js', '-w', '-o', 'dist/hello.bundle.js'],
    abortTimeout: 3000,
  })
  expect(out.stdout).toMatchInlineSnapshot(`
    "Watching changes in the project directory...
    "
  `)
  expect(out.signal).toBe('SIGTERM') // SIGTERM exit code
})
