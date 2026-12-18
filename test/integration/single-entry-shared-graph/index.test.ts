import { expect, test } from 'vitest'
import { createRequire } from 'module'
import path from 'path'
import { pathToFileURL } from 'url'
import { bunchee } from '../../testing-utils'

test('shares one JS and one declaration graph across single-entry formats', async () => {
  const out = await bunchee.run(__dirname, { env: { PROFILE: '1' } })
  expect(out.code).toBe(0)
  expect(out.stderr).toBe('')
  const events = out.stdout
    .split('\n')
    .filter((line) => line.startsWith('BUNCHEE_PROFILE '))
    .map((line) => JSON.parse(line.slice('BUNCHEE_PROFILE '.length)))
  const graphs = events.filter((event) => event.phase === 'rollup.graph')
  expect(graphs.map((event) => event.details.kind).sort()).toEqual([
    'dts',
    'js',
  ])
  expect(graphs.every((event) => event.details.inputs === 1)).toBe(true)

  const files = out.dist.contents()
  expect(files['index.d.ts']).toContain('declare const answer: number')
  expect(files['index.d.cts']).toContain('declare const answer: number')
  const require = createRequire(import.meta.url)
  expect(require(path.join(out.dist.dir, 'index.cjs')).answer).toBe(42)
  expect(
    (await import(pathToFileURL(path.join(out.dist.dir, 'index.js')).href))
      .answer,
  ).toBe(42)
})
