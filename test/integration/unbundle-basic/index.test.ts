import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

const out = bunchee.once(__dirname, { args: ['--unbundle'] })

test('reachable modules mirror src, keep exact exports paths, and skip the rest', async () => {
  expect(out.code).toBe(0)
  expect(out.stderr).toBe('')
  expect(out.dist.files()).toEqual([
    '_internal/value.js',
    'bin/cli.js',
    'client/button.js',
    'client/index.js',
    'index.js',
    'utils/format.js',
  ])
  const files = out.dist.contents()
  expect(files['index.js']).toContain("'./utils/format.js'")
  expect(files['bin/cli.js']).toContain("'../_internal/value.js'")
})

test('directives and shebangs stay on the files that declare them', async () => {
  const files = out.dist.contents()
  expect(files['client/button.js']).toMatch(/^['"]use client['"]/)
  expect(files['client/index.js']).toMatch(/^['"]use client['"]/)
  expect(files['index.js']).not.toContain('use client')
  expect(files['bin/cli.js']).toMatch(/^#!\/usr\/bin\/env node/)
  for (const file of ['index.js', '_internal/value.js', 'utils/format.js'])
    expect(files[file]).not.toContain('#!')
})

test('the log lists public entries and summarizes internal modules', async () => {
  expect(out.stdout).not.toContain('_internal/value.js')
  expect(out.stdout).toMatch(/\+ \d+ internal modules?/)
  // Without a sideEffects field the build suggests one, as info.
  expect(out.stdout).toContain('sideEffects')
})

test('minification produces a sourcemap for each emitted module', async () => {
  const result = await bunchee.run(__dirname, {
    args: ['--unbundle', '--minify'],
  })
  expect(result).toSucceed()
  const names = result.dist.files()
  expect(names.filter((name) => !name.endsWith('.map'))).toHaveLength(6)
  for (const name of names.filter((name) => !name.endsWith('.map')))
    expect(names).toContain(`${name}.map`)
})
