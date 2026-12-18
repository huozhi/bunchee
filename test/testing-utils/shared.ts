import path from 'path'
import { beforeAll, beforeEach } from 'vitest'
import { printOutput } from './execute'
import { type Fixture, fixture } from './fixture'
import type { CreateTestResultExtra } from './helpers'

export {
  executeBunchee,
  type ExcuteBuncheeResult,
  type ExecuteOptions,
} from './execute'
import type { ExcuteBuncheeResult, ExecuteOptions } from './execute'

type JobOptions = {
  args: string[]
  options: ExecuteOptions
  directory: string
  abortTimeout?: number
}

/** Builds `directory`'s fixture now, inside a test. */
export async function createAsyncTest({
  args,
  options,
  directory,
  abortTimeout,
}: JobOptions) {
  const fx = fixture(directory)
  const result = await fx.build({ args, abortTimeout, ...options })
  const outputIndex = args.indexOf('-o')
  return {
    ...result,
    dir: fx.dir,
    distDir: fx.distDir,
    distFile:
      outputIndex === -1 ? '' : path.join(fx.dir, args[outputIndex + 1]),
  }
}

/** Builds `directory`'s fixture once, before the tests of the file or block. */
export function createSyncTest({
  args,
  options,
  directory,
  abortTimeout,
  hookTimeout,
  beforeBuild,
}: JobOptions & {
  hookTimeout?: number
  beforeBuild?: (fx: Fixture) => unknown
}): Omit<CreateTestResultExtra, 'distFile'> & {
  job: ExcuteBuncheeResult
  fixture: Fixture
} {
  const fx = fixture(directory)
  let result: ExcuteBuncheeResult | undefined
  const resultProxy = new Proxy(
    {},
    { get: (_, key) => (result as any)?.[key] ?? null },
  ) as ExcuteBuncheeResult

  beforeAll(async () => {
    await beforeBuild?.(fx)
    result = await fx.build({ args, abortTimeout, ...options })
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
    dir: fx.dir,
    distDir: fx.distDir,
    fixture: fx,
  }
}
