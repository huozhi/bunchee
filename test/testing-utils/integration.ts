import {
  createSyncTest,
  executeBunchee,
  type ExcuteBuncheeResult,
  type ExecuteOptions,
} from './shared'

type IntegrationTestOptions = {
  args?: string[]
  options?: ExecuteOptions
  abortTimeout?: number
  hookTimeout?: number
  directory: string
  /** Runs on the fixture's copy before the build, such as to seed `dist`. */
  beforeBuild?: (dir: string) => unknown
}

/** Sync testing helper */
export function createJob({
  args,
  options,
  abortTimeout,
  hookTimeout,
  directory,
  beforeBuild,
}: IntegrationTestOptions) {
  return createSyncTest<ExcuteBuncheeResult>({
    args: args ?? [],
    options: options ?? {},
    abortTimeout,
    hookTimeout,
    directory,
    beforeBuild,
    run: executeBunchee,
  })
}
