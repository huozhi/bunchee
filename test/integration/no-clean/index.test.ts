import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

/** A file in dist from an earlier build. */
const files = { 'dist/no-clean.json': '{}' }

describe('integration - no-clean flag', () => {
  const out = bunchee.once(__dirname, { args: ['--no-clean'], files })

  it('should not clean dist with --no-clean flag', () => {
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['index.js', 'index.d.ts', 'no-clean.json'])
    expect(out).toHaveDistContent({
      // TypeScript 7 declares the arrow function as a function.
      'index.d.ts':
        /declare (const _default: \(\) => string|function _default\(\): string);/,
    })
  })
})

describe('integration - no-clean default', () => {
  const out = bunchee.once(__dirname, { files })

  it('should clean dist by default', () => {
    expect(out).toSucceed()
    expect(out.dist.exists('no-clean.json')).toBe(false)
    expect(out).toHaveDistFiles(['index.js'])
  })
})
