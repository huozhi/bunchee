import path from 'path'
import { bunchee } from './bunchee'
import type { ExecuteOptions } from './execute'

export {
  executeBunchee,
  type ExcuteBuncheeResult,
  type ExecuteOptions,
} from './execute'

type JobOptions = {
  args: string[]
  options: ExecuteOptions
  directory: string
  abortTimeout?: number
}

/** `runCli`: now `bunchee.run`. */
export async function createAsyncTest({
  args,
  options,
  directory,
  abortTimeout,
}: JobOptions) {
  const out = await bunchee.run(directory, { args, abortTimeout, ...options })
  const outputIndex = args.indexOf('-o')
  return {
    code: out.code,
    signal: out.signal,
    stdout: out.stdout,
    stderr: out.stderr,
    dir: out.dir,
    distDir: out.dist.dir,
    distFile:
      outputIndex === -1 ? '' : path.join(out.dir, args[outputIndex + 1]),
  }
}

/** `createJob`: now `bunchee.once`. */
export function createSyncTest({
  args,
  options,
  directory,
  abortTimeout,
  hookTimeout,
}: JobOptions & { hookTimeout?: number }) {
  const out = bunchee.once(directory, {
    args,
    abortTimeout,
    hookTimeout,
    ...options,
  })
  return { job: out, dir: out.dir, distDir: out.dist.dir }
}
