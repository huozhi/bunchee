// Build a fixture with `bunchee.run` or `bunchee.once`, and check the output
// with `expect(out).toSucceed()`, `toHaveDistFiles` and `toHaveDistContent`.
// `fixture` is for tests that change sources between builds, or that call the
// API rather than the CLI.
export { bunchee, type BuildOutput } from './bunchee'
export { fixture, type Fixture } from './fixture'
import './matchers'

export const isWindows = process.platform === 'win32'

/** The file names in bunchee's build log, without their sizes. */
export function getChunkFileNamesFromLog(log: string) {
  return log
    .split('\n')
    .map((line: string) => line.replace(/\s*\d+ K?B\s*/, '').trim())
}
