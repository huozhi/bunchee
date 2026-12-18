import {
  createAsyncTest,
  executeBunchee,
  type ExcuteBuncheeResult,
  type ExecuteOptions,
} from './shared'

export async function runCli({
  args,
  options,
  abortTimeout,
  directory,
}: {
  args?: string[]
  options?: ExecuteOptions
  abortTimeout?: number
  directory: string
}) {
  return await createAsyncTest<ExcuteBuncheeResult>({
    directory,
    args: args ?? [],
    options: options ?? {},
    abortTimeout,
    run: executeBunchee,
  })
}
