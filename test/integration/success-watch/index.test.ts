import { fork } from 'child_process'
import path from 'path'
import { expect, it, onTestFinished } from 'vitest'
import { fixture, isWindows, type Fixture } from '../../testing-utils'

const packageJson = {
  name: 'success-watch',
  type: 'module',
  exports: {
    types: './dist/index.d.ts',
    default: './dist/index.js',
  },
}

function watch(fx: Fixture, command: string) {
  const bin = process.env.POST_BUILD
    ? '../../../dist/bin/cli.js'
    : '../../../src/bin/index.ts'
  const ps = fork(
    path.resolve(__dirname, bin),
    ['--cwd', fx.dir, '-w', '--success', command],
    { execArgv: ['--import', 'tsx'], stdio: 'pipe' },
  )
  let output = ''
  ps.stdout?.on('data', (chunk) => (output += chunk))
  ps.stderr?.on('data', (chunk) => (output += chunk))
  onTestFinished(() => void ps.kill('SIGTERM'))
  return () => output
}

/**
 * Waits for `check`. `retry` runs until then, as an edit made before the watcher
 * has started watching the file is missed. It runs less and less often: each
 * edit starts a new build, and the command only runs once builds have finished.
 */
async function waitFor(
  check: () => boolean,
  output: () => string,
  retry?: () => void,
) {
  const deadline = Date.now() + 30_000
  let retryDelay = 2_000
  let nextRetry = Date.now() + retryDelay
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Timed out:\n${output()}`)
    if (retry && Date.now() >= nextRetry) {
      retry()
      retryDelay *= 2
      nextRetry = Date.now() + retryDelay
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

const count = (text: string, part: string) => text.split(part).length - 1

it('runs the command after the first build and each successful rebuild', async () => {
  const fx = fixture({
    'package.json': packageJson,
    'tsconfig.json': {},
    'src/index.ts': `console.log('run one')\nexport const a = 1\n`,
  })
  const output = watch(fx, 'node dist/index.js')
  await waitFor(() => output().includes('run one'), output)
  // Once for the JS and declaration graphs together.
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(count(output(), 'run one')).toBe(1)

  const broken = () => fx.write('src/index.ts', `export const = \n`)
  broken()
  await waitFor(() => output().includes('⨯'), output, broken)
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(count(output(), 'run one')).toBe(1)

  const fixed = () =>
    fx.write('src/index.ts', `console.log('run two')\nexport const a = 2\n`)
  fixed()
  await waitFor(() => output().includes('run two'), output, fixed)
}, 90_000)

// `&&` keeps the shell as the parent of the server.
it.skipIf(isWindows)(
  'stops a command that is still running before it starts again',
  async () => {
    const server = (name: string) =>
      [
        `console.log('start ${name} ' + process.pid)`,
        `setInterval(() => {}, 1000)`,
      ].join('\n')
    const fx = fixture({
      'package.json': { ...packageJson, exports: './dist/index.js' },
      'src/index.js': server('one'),
    })
    const output = watch(fx, 'node -e 0 && node dist/index.js; exit 0')
    const pidOf = (name: string) =>
      Number(new RegExp(`start ${name} (\\d+)`).exec(output())?.[1])
    const isAlive = (pid: number) => {
      try {
        return process.kill(pid, 0)
      } catch {
        return false
      }
    }
    onTestFinished(() => {
      for (const name of ['one', 'two'])
        if (pidOf(name) && isAlive(pidOf(name))) process.kill(pidOf(name))
    })

    await waitFor(() => pidOf('one') > 0, output)
    expect(isAlive(pidOf('one'))).toBe(true)
    const edit = () => fx.write('src/index.js', server('two'))
    edit()
    await waitFor(() => pidOf('two') > 0, output, edit)
    expect(isAlive(pidOf('one'))).toBe(false)
  },
  90_000,
)
