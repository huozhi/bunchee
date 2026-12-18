import { beforeAll, beforeEach, onTestFailed } from 'vitest'
import { fork } from 'child_process'
import { CreateTestResultExtra } from './helpers'
import path from 'path'
import * as debug from './debug'
import { copyForBuild, planCopyForBuild } from './fixture'

export async function createAsyncTest<T>({
  args,
  options,
  directory,
  abortTimeout,
  run,
}: {
  args: string[]
  options: ExecuteOptions
  directory: string
  abortTimeout?: number
  run: (
    args: string[],
    options: ExecuteOptions,
    processOptions?: { abortTimeout?: number },
  ) => Promise<T>
}) {
  const fixturesDir = copyForBuild(directory)
  const distDir = path.join(fixturesDir, './dist')
  let distFile = ''

  if (!args.includes('--cwd')) {
    args.push('--cwd', fixturesDir)
  }
  const outputIndex = args.indexOf('-o')
  if (outputIndex !== -1) {
    distFile = path.join(fixturesDir, args[outputIndex + 1])
  }

  const result = await run(args, options, { abortTimeout })
  reportOutputOnFailure(() => result)
  return {
    ...result,
    dir: fixturesDir,
    distDir,
    distFile,
  }
}

export function createSyncTest<T>({
  args,
  options,
  directory,
  abortTimeout,
  hookTimeout,
  beforeBuild,
  run,
}: {
  args: string[]
  options: ExecuteOptions
  directory: string
  abortTimeout?: number
  hookTimeout?: number
  beforeBuild?: (dir: string) => unknown
  run: (
    args: string[],
    options: ExecuteOptions,
    processOptions?: { abortTimeout?: number },
  ) => Promise<T>
}): Omit<CreateTestResultExtra, 'distFile'> & { job: T } {
  const fixture = planCopyForBuild(directory)
  const fixturesDir = fixture.dir
  const distDir = path.join(fixturesDir, './dist')

  if (!args.includes('--cwd')) {
    args.push('--cwd', fixturesDir)
  }

  let result = undefined
  const resultProxy = new Proxy(
    {},
    {
      get(_, key) {
        return result?.[key] ?? null
      },
    },
  ) as any

  beforeAll(async () => {
    fixture.create()
    await beforeBuild?.(fixturesDir)
    result = await run(args, options, { abortTimeout })
  }, hookTimeout)
  // The build runs once for the whole file; its output is shown with the
  // first test that fails.
  let reported = false
  beforeEach((context) => {
    context.onTestFailed(() => {
      if (reported) return
      reported = true
      printOutput(result)
    })
  })

  return {
    get job() {
      return resultProxy
    },
    distDir,
    dir: fixturesDir,
  }
}

/**
 * The child's output is printed only when it helps: with the test that fails,
 * or always with TEST_VERBOSE. Tests that expect a build to fail would
 * otherwise fill the log with errors that are not failures.
 */
function printOutput(result: unknown) {
  const { stdout, stderr } = (result ?? {}) as Partial<ExcuteBuncheeResult>
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
}

export function reportOutputOnFailure(result: () => unknown) {
  try {
    onTestFailed(() => printOutput(result()))
  } catch {
    // Not inside a running test: nothing to attach to.
  }
}

export type ExecuteOptions = {
  /** Variables for the bunchee process, over those of the test runner. */
  env?: NodeJS.ProcessEnv
  /** Node.js options for the bunchee process, such as `--import` hooks. */
  execArgv?: string[]
}

export type ExcuteBuncheeResult = {
  code: number | null
  signal: NodeJS.Signals | null
  stdout: string
  stderr: string
}

export async function executeBunchee(
  args: string[],
  options: ExecuteOptions,
  processOptions?: { abortTimeout?: number },
): Promise<ExcuteBuncheeResult> {
  debug.log(`Command: bunchee ${args.join(' ')}`)

  const assetPath = process.env.POST_BUILD
    ? '../../dist/bin/cli.js'
    : '../../src/bin/index.ts'

  // The test's own variables win over the runner's environment. NODE_ENV is
  // left out unless a test sets it: vitest sets it to `test`, and bunchee
  // inlines it, so output would otherwise depend on the runner.
  const { NODE_ENV: _runnerNodeEnv, ...inherited } = process.env
  const ps = fork(path.resolve(__dirname, assetPath), args, {
    execArgv: ['--import', 'tsx', ...(options.execArgv ?? [])],
    stdio: 'pipe',
    env: { ...inherited, ...options.env },
  })
  let stderr = ''
  let stdout = ''
  ps.stdout?.on('data', (chunk) => (stdout += chunk.toString()))
  ps.stderr?.on('data', (chunk) => (stderr += chunk.toString()))

  if (typeof processOptions?.abortTimeout === 'number') {
    setTimeout(() => {
      ps.kill('SIGTERM')
    }, processOptions.abortTimeout)
  }

  const [code, signal] = await new Promise<
    [number | null, NodeJS.Signals | null]
  >((resolve) => {
    ps.on('close', (code, signal) => resolve([code, signal]))
  })
  if (process.env.TEST_VERBOSE) printOutput({ stdout, stderr })

  return { code, stdout, stderr, signal }
}
