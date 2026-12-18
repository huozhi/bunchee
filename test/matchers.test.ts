import { describe, expect, it } from 'vitest'
import { bunchee } from './testing-utils'

// The build assertions say what went wrong, so a failing test needs no
// rerun with TEST_VERBOSE to see it.
describe('build assertions', () => {
  it('report a failed build with its stderr', async () => {
    const out = await bunchee.run({
      'package.json': { type: 'module', exports: './dist/index.js' },
      'src/index.js': 'export const = ',
    })
    expect(out).not.toSucceed()
    expect(() => expect(out).toSucceed()).toThrow(
      /expected the build to succeed, but it exited with code 1:\n[\s\S]*index\.js/,
    )
  })

  it('report missing files with what dist has, and content that differs', async () => {
    const out = await bunchee.run({
      'package.json': { type: 'module', exports: './dist/index.js' },
      'src/index.js': 'export const value = 1',
    })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['index.js'])
    expect(out).toHaveDistContent({ 'index.js': 'const value = 1' })
    // A regular expression and a function work too.
    expect(out).toHaveDistContent({ 'index.js': /export \{ value \}/ })
    expect(out).toHaveDistContent({
      'index.js': (content) => content.includes('export'),
    })
    expect(() => expect(out).toHaveDistFiles(['missing.js'])).toThrow(
      'expected dist to have missing.js; it has:\n  index.js',
    )
    expect(() => expect(out).toHaveDistContent({ 'index.js': /nope/ })).toThrow(
      'index.js was expected to match /nope/:\nconst value = 1',
    )
  })
})
