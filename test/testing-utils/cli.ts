import type { ExecuteOptions } from './execute'
import { createAsyncTest } from './shared'

/** Prefer `bunchee.run(directory, { args })`. */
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
