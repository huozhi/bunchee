import { fork } from 'child_process'
import fs from 'fs'
import path from 'path'
import { it, onTestFinished } from 'vitest'
import { fixture, type Fixture } from '../../testing-utils'

function watch(fx: Fixture) {
  const bin = process.env.POST_BUILD
    ? '../../../dist/bin/cli.js'
    : '../../../src/bin/index.ts'
  const ps = fork(path.resolve(__dirname, bin), ['--cwd', fx.dir, '--watch'], {
    execArgv: ['--import', 'tsx'],
    stdio: 'pipe',
  })
  let output = ''
  ps.stdout?.on('data', (chunk) => (output += chunk))
  ps.stderr?.on('data', (chunk) => (output += chunk))
  onTestFinished(() => void ps.kill('SIGTERM'))
  return () => output
}

/**
 * Makes an edit and waits for its result. The edit is made again, less and less
 * often, as one made before the watcher watches the file is missed.
 */
async function editUntil(
  edit: () => void,
  check: () => boolean,
  output: () => string,
) {
  edit()
  const deadline = Date.now() + 30_000
  let retryDelay = 2_000
  let nextRetry = Date.now() + retryDelay
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Timed out:\n${output()}`)
    if (Date.now() >= nextRetry) {
      edit()
      retryDelay *= 2
      nextRetry = Date.now() + retryDelay
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

const files = {
  'package.json': {
    name: 'watch-rename',
    type: 'module',
    exports: './dist/index.js',
  },
  'src/index.js': `export { value } from './value'\n`,
  'src/value.js': `export const value = 'one'\n`,
}
const built = (fx: Fixture, text: string) =>
  fx.exists('dist/index.js') && fx.read('dist/index.js').includes(text)
const wait = () => {}

it('follows a module that is renamed, without an edit of its importer', async () => {
  const fx = fixture(files)
  const output = watch(fx)
  await editUntil(wait, () => built(fx, 'one'), output)

  fx.write('src/value.jsx', `export const value = 'two'\n`)
  await editUntil(
    () => fs.rmSync(path.join(fx.dir, 'src/value.js'), { force: true }),
    () => built(fx, 'two'),
    output,
  )
}, 60_000)

it('finds a module created after a build that failed without it', async () => {
  const fx = fixture({
    ...files,
    'tsconfig.json': {},
  })
  const output = watch(fx)
  await editUntil(wait, () => built(fx, 'one'), output)

  // `.ts` is only found by the resolver that remembers which files exist.
  const importer = (n: number) =>
    fx.write(
      'src/index.js',
      `export { late } from './late'\nexport const n = ${n}\n`,
    )
  await editUntil(
    () => importer(1),
    () => output().includes('late') || built(fx, 'n = 1'),
    output,
  )
  fx.write('src/late.ts', `export const late: string = 'late'\n`)
  await editUntil(
    () => importer(2),
    () => built(fx, 'n = 2') && built(fx, `'late'`),
    output,
  )
}, 60_000)
