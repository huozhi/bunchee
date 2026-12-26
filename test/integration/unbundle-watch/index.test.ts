import { fork } from 'child_process'
import path from 'path'
import { expect, it, onTestFinished } from 'vitest'
import { fixture, type Fixture } from '../../testing-utils'

function watch(fx: Fixture) {
  const bin = process.env.POST_BUILD
    ? '../../../dist/bin/cli.js'
    : '../../../src/bin/index.ts'
  const ps = fork(
    path.resolve(__dirname, bin),
    ['--cwd', fx.dir, '--unbundle', '--watch'],
    { execArgv: ['--import', 'tsx'], stdio: 'pipe' },
  )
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

/** Whether every file is in `dist`, with the text. */
const has = (fx: Fixture, files: string[], text: string) =>
  files.every((file) => {
    const name = `dist/${file}`
    return fx.exists(name) && fx.read(name).includes(text)
  })
const wait = () => {}

it('rebuilds the modules and declarations of every format', async () => {
  const fx = fixture({
    'package.json': {
      name: 'unbundle-watch',
      type: 'module',
      sideEffects: false,
      exports: {
        import: { types: './dist/index.d.ts', default: './dist/index.js' },
        require: { types: './dist/index.d.cts', default: './dist/index.cjs' },
      },
    },
    'tsconfig.json': {},
    'src/index.ts': `export { value } from './utils/value'\n`,
    'src/utils/value.ts': `export const value = 1\n`,
  })
  const output = watch(fx)
  const all = (name: string) =>
    ['js', 'cjs', 'd.ts', 'd.cts'].map((ext) => `${name}.${ext}`)
  await editUntil(wait, () => has(fx, all('utils/value'), 'value'), output)

  // An edit of an internal module.
  await editUntil(
    () => fx.write('src/utils/value.ts', `export const value = 'two'\n`),
    () => has(fx, all('utils/value'), 'two'),
    output,
  )

  // A new module.
  fx.write('src/utils/added.ts', `export const added = 'added'\n`)
  await editUntil(
    () =>
      fx.write(
        'src/index.ts',
        `export { value } from './utils/value'\nexport { added } from './utils/added'\n`,
      ),
    () =>
      has(fx, all('utils/added'), 'added') && has(fx, all('index'), 'added'),
    output,
  )
  expect(output()).not.toContain('⨯')
}, 90_000)

it('reports a conflict, and goes on once it is fixed', async () => {
  const fx = fixture({
    'package.json': {
      name: 'unbundle-watch-conflict',
      type: 'module',
      sideEffects: false,
      exports: './dist/clash.js',
    },
    'src/index.js': `export const a = 1\n`,
    'src/clash.js': `export const clash = 1\n`,
  })
  const output = watch(fx)
  await editUntil(wait, () => has(fx, ['clash.js'], 'a = 1'), output)
  await editUntil(
    () => fx.write('src/index.js', `export { clash } from './clash'\n`),
    () => output().includes('BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT'),
    output,
  )
  await editUntil(
    () => fx.write('src/index.js', `export const fixed = 1\n`),
    () => has(fx, ['clash.js'], 'fixed'),
    output,
  )
}, 90_000)
