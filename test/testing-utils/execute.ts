import { fork } from 'child_process'
import path from 'path'
import { onTestFailed } from 'vitest'
import * as debug from './debug'

/**
 * The child's output is printed only when it helps: with the test that fails,
 * or always with TEST_VERBOSE. Tests that expect a build to fail would
 * otherwise fill the log with errors that are not failures.
 */
export function printOutput(result: unknown) {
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
  // inlines it, so output would otherwise depend on the runner. NO_COLOR keeps
  // the output plain, as a CI environment otherwise turns colors on.
  const { NODE_ENV: _runnerNodeEnv, ...inherited } = process.env
  const ps = fork(path.resolve(__dirname, assetPath), args, {
    execArgv: ['--import', 'tsx', ...(options.execArgv ?? [])],
    stdio: 'pipe',
    env: { ...inherited, NO_COLOR: '1', ...options.env },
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
