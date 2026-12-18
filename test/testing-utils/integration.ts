import type { ExecuteOptions } from './execute'
import type { Fixture } from './fixture'
import { createSyncTest } from './shared'

/**
 * Builds a checked-in fixture once, before the tests of the file or block:
 * `const { job, distDir } = createJob({ directory: __dirname })`.
 */
export function createJob({
  args,
  options,
  ...rest
}: {
  args?: string[]
  options?: ExecuteOptions
  abortTimeout?: number
  hookTimeout?: number
  directory: string
  /** Changes the fixture before the build, such as `fx.write(...)`. */
  beforeBuild?: (fx: Fixture) => unknown
}) {
  return createSyncTest({ args: args ?? [], options: options ?? {}, ...rest })
}
