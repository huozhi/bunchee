import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'
import { bunchee } from '../../testing-utils'
let dir: string
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'bunchee-unbundle-errors-'))
  await mkdir(path.join(dir, 'src'))
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'unbundle-errors',
      type: 'module',
      exports: './dist/index.js',
    }),
  )
  await writeFile(path.join(dir, 'src/index.js'), 'export const value = 42')
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test('rejects a single output file', async () => {
  const result = await bunchee.run(dir, {
    args: ['--unbundle', '-o', 'dist/output.js'],
  })
  expect(result.code).not.toBe(0)
  expect(result.stderr).toContain('BUNCHEE_UNBUNDLE_SINGLE_OUTPUT')
})

test('rejects modules of no named package', async () => {
  // The closest package.json of the module is a workspace root without a name.
  const app = path.join(dir, 'app')
  await mkdir(path.join(app, 'src'), { recursive: true })
  await writeFile(path.join(dir, 'package.json'), '{ "private": true }')
  await writeFile(
    path.join(app, 'package.json'),
    '{ "name": "app", "type": "module", "exports": "./dist/index.js" }',
  )
  await writeFile(path.join(dir, 'outside.js'), 'export const value = 1')
  await writeFile(
    path.join(app, 'src/index.js'),
    "export { value } from '../../outside.js'",
  )
  const result = await bunchee.run(app, { args: ['--unbundle'] })
  expect(result.code).not.toBe(0)
  expect(result.stderr).toContain('BUNCHEE_UNBUNDLE_OUTSIDE_ROOT')
  expect(result.stderr).toContain('outside.js')
})

test('rejects collisions between internal module paths and explicit exports paths', async () => {
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'unbundle-errors',
      type: 'module',
      exports: './dist/clash.js',
    }),
  )
  await writeFile(
    path.join(dir, 'src/index.js'),
    "export { value } from './clash.js'",
  )
  await writeFile(path.join(dir, 'src/clash.js'), 'export const value = 1')
  const result = await bunchee.run(dir, { args: ['--unbundle'] })
  expect(result.code).not.toBe(0)
  expect(result.stderr).toContain('BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT')
  expect(result.stderr).toContain('index.js')
  expect(result.stderr).toContain('clash.js')
})

test('requires declared exports instead of inferring an entry output from main', async () => {
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'unbundle-errors',
      type: 'module',
      main: './dist/index.js',
    }),
  )
  const result = await bunchee.run(dir, { args: ['--unbundle'] })
  expect(result.code).not.toBe(0)
  expect(result.stderr).toContain('BUNCHEE_UNBUNDLE_NO_EXPORTS')
  expect(result.stderr).toContain(
    'requires package.json exports or bin entries',
  )
})

test('the Node API exposes unbundle, its error names, and switches modes cleanly', async () => {
  await writeFile(
    path.join(dir, 'src/index.js'),
    "export { value } from './helper.js'",
  )
  await writeFile(path.join(dir, 'src/helper.js'), 'export const value = 42')
  const { execFile } = await import('child_process')
  const { promisify } = await import('util')
  const { pathToFileURL } = await import('url')
  const api = path.resolve(
    __dirname,
    process.env.POST_BUILD ? '../../../dist/index.js' : '../../../src/index.ts',
  )
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--import',
    'tsx',
    '--input-type=module',
    '-e',
    `
    import { bundle } from ${JSON.stringify(pathToFileURL(api).href)};
    import { existsSync, writeFileSync, unlinkSync, realpathSync } from 'node:fs';
    // Use one canonical spelling so macOS /var aliases cannot hide stale cleanup state.
    const cwd = realpathSync(${JSON.stringify(dir)});
    const found = [];
    for (const unbundle of [true, false, true]) {
      if (found.length === 2) {
        unlinkSync(cwd + '/src/helper.js');
        writeFileSync(cwd + '/src/helper.ts', 'export const value = 43');
        writeFileSync(cwd + '/src/index.js', "export { value } from './helper.ts'");
      }
      await bundle('', { cwd, unbundle, clean: true, dts: false, runtime: 'node' });
      found.push(existsSync(cwd + '/dist/helper.js'));
    }
    console.log(JSON.stringify(found));
    try { await bundle('', { cwd, unbundle: true, file: 'dist/index.js' }) }
    catch (error) { console.log(error.name) }
  `,
  ])
  const lines = stdout.trim().split('\n')
  // Build notices may precede the results.
  expect(lines.at(-2)).toBe('[true,false,true]')
  expect(lines.at(-1)).toBe('BUNCHEE_UNBUNDLE_SINGLE_OUTPUT')
})
