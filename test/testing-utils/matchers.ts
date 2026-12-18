import { expect } from 'vitest'
import type { BuildOutput } from './bunchee'

type ContentCondition = string | RegExp | ((content: string) => boolean)

/**
 * Assertions on a build, registered for every test file by `test/setup.ts`:
 *
 * ```ts
 * expect(out).toSucceed()
 * expect(out).toHaveDistFiles(['index.js', 'index.d.ts'])
 * expect(out).toHaveDistContent({ 'index.js': /export/, 'index.d.ts': 'declare' })
 * ```
 *
 * A failure says what was found, and `toSucceed` shows the build's stderr.
 */
declare module 'vitest' {
  interface Assertion<T = any> {
    /** The build exited with code 0. */
    toSucceed(): T
    /** `dist` has these files, by paths in it; others may be there too. */
    toHaveDistFiles(files: string[]): T
    /**
     * Each `dist` file exists and contains the string, matches the pattern, or
     * passes the function.
     */
    toHaveDistContent(conditions: Record<string, ContentCondition>): T
  }
}

const MAX_SNIPPET = 2000

function snippet(text: string) {
  return text.length > MAX_SNIPPET ? text.slice(0, MAX_SNIPPET) + '\n…' : text
}

expect.extend({
  toSucceed(out: BuildOutput) {
    const pass = out.code === 0
    return {
      pass,
      message: () =>
        pass
          ? 'expected the build to fail, but it exited with code 0'
          : `expected the build to succeed, but it exited with ${
              out.signal ? `signal ${out.signal}` : `code ${out.code}`
            }:\n${snippet(out.stderr || out.stdout)}`,
    }
  },

  toHaveDistFiles(out: BuildOutput, files: string[]) {
    const missing = files.filter((file) => !out.dist.exists(file))
    const pass = missing.length === 0
    return {
      pass,
      message: () =>
        pass
          ? `expected dist not to have ${files.join(', ')}`
          : `expected dist to have ${missing.join(', ')}; it has:\n  ${
              out.dist.files().join('\n  ') || '(nothing)'
            }`,
    }
  },

  toHaveDistContent(
    out: BuildOutput,
    conditions: Record<string, ContentCondition>,
  ) {
    const failures: string[] = []
    for (const [file, condition] of Object.entries(conditions)) {
      if (!out.dist.exists(file)) {
        failures.push(`${file} is missing`)
        continue
      }
      const content = out.dist.read(file)
      const ok =
        typeof condition === 'string'
          ? content.includes(condition)
          : condition instanceof RegExp
            ? condition.test(content)
            : condition(content)
      if (!ok) {
        const wanted =
          typeof condition === 'function'
            ? 'to pass the check'
            : typeof condition === 'string'
              ? `to contain ${JSON.stringify(condition)}`
              : `to match ${condition}`
        failures.push(`${file} was expected ${wanted}:\n${snippet(content)}`)
      }
    }
    const pass = failures.length === 0
    return {
      pass,
      message: () =>
        pass
          ? 'expected dist files not to have that content'
          : failures.join('\n\n'),
    }
  },
})
