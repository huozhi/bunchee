import type { ExecuteOptions } from './execute'
import { createAsyncTest } from './shared'

/** Builds a checked-in fixture inside a test. */
export async function runCli({
  args,
  options,
  ...rest
}: {
  args?: string[]
  options?: ExecuteOptions
  abortTimeout?: number
  directory: string
}) {
  return createAsyncTest({ args: args ?? [], options: options ?? {}, ...rest })
}
