import type { ExecuteOptions } from './execute'
import { createSyncTest } from './shared'

/** Prefer `bunchee.once(directory, { args })`. */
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
}) {
  return createSyncTest({ args: args ?? [], options: options ?? {}, ...rest })
}
