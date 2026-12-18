import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach } from 'vitest'
import type { ExcuteBuncheeResult, ExecuteOptions } from './execute'
import { printOutput } from './execute'
import { type Fixture, fixture, type FixtureSource } from './fixture'

/**
 * Builds a fixture with bunchee, in a copy of its own (see `fixture.ts`):
 *
 * ```ts
 * const out = bunchee.once(__dirname)                     // one build for the file
 * const out = await bunchee.run(__dirname, { args: ['-m'] })   // a build in a test
 * const out = await bunchee.run({ 'src/index.ts': 'export const a = 1' })
 *
 * expect(out).toSucceed()
 * expect(out).toHaveDistFiles(['index.js'])
 * expect(out).toHaveDistContent({ 'index.js': 'const a = 1' })
 * out.dist.read('index.js')
 * ```
 */
export const bunchee = {
  /** Builds now, inside a test. */
  async run(source: FixtureSource, options: RunOptions = {}) {
    const out = createOutput(source, options)
    return out.rerun(options)
  },

  /**
   * Builds once, before the tests of the file or `describe` block. The output
   * is filled in when they run; a failing test shows the build's output.
   */
  once(source: FixtureSource, { hookTimeout, ...options }: OnceOptions = {}) {
    const out = createOutput(source, options)
    beforeAll(() => out.rerun(options), hookTimeout)
    let reported = false
    beforeEach((context) => {
      context.onTestFailed(() => {
        if (reported) return
        reported = true
        printOutput(out)
      })
    })
    return out
  },
}

export type RunOptions = ExecuteOptions & {
  args?: string[]
  /** Files written into the fixture before the build; objects as JSON. */
  files?: Record<string, string | object>
  /** Stops the build after this many milliseconds, for watch mode. */
  abortTimeout?: number
}

export type OnceOptions = RunOptions & { hookTimeout?: number }

export type BuildOutput = ExcuteBuncheeResult & {
  /** The fixture's directory: the copy that was built. */
  readonly dir: string
  /** A file's text, by its path in the fixture, such as `package.json`. */
  read(file: string): string
  exists(file: string): boolean
  /** The `dist` directory, by paths in it. */
  readonly dist: DistView
  /** Builds the same copy again, with these options; returns this output. */
  rerun(options?: Omit<RunOptions, 'files'>): Promise<BuildOutput>
  /** The fixture, for tests that change it between builds. */
  readonly fixture: Fixture
}

export type DistView = {
  readonly dir: string
  /** Every file, as sorted `/` paths. */
  files(): string[]
  read(file: string): string
  exists(file: string): boolean
  /** Every file's text, by path. */
  contents(): Record<string, string>
}

function createOutput(
  source: FixtureSource,
  { files }: Pick<RunOptions, 'files'>,
): BuildOutput {
  const fx = fixture(source)
  for (const [file, content] of Object.entries(files ?? {})) {
    fx.write(file, content)
  }
  const distFile = (file: string) => path.join(fx.distDir, file)
  const out: BuildOutput = {
    code: null,
    signal: null,
    stdout: '',
    stderr: '',
    dir: fx.dir,
    fixture: fx,
    read: (file) => fx.read(file),
    exists: (file) => fx.exists(file),
    dist: {
      dir: fx.distDir,
      files: () => fx.files('dist'),
      read: (file) => fx.read(path.join('dist', file)),
      exists: (file) => fs.existsSync(distFile(file)),
      contents: () =>
        Object.fromEntries(
          fx.files('dist').map((file) => [file, fx.read(`dist/${file}`)]),
        ),
    },
    async rerun({ args, env, execArgv, abortTimeout } = {}) {
      const result = await fx.build({ args, env, execArgv, abortTimeout })
      Object.assign(out, result)
      return out
    },
  }
  return out
}
