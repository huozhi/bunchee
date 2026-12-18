import { describe, expect, it } from 'vitest'
import { bunchee } from '../../../testing-utils'

describe('integration - single-entry', () => {
  const out = bunchee.once(__dirname)
  it('should warn on invalid exports as CJS', async () => {
    const { stdout, stderr } = out
    const distFiles = ['index.js', 'index.d.ts']

    expect(out).toHaveDistFiles(distFiles)
    expect(out).toHaveDistContent({
      'index.js': `Object.defineProperty(exports, '__esModule', { value: true });`,
      // TypeScript 7 declares the arrow function as a function.
      'index.d.ts':
        /declare (const _default: \(\) => string|function _default\(\): string);/,
    })

    const log = `\
    dist/index.d.ts
    dist/index.js`

    expect(stderr).not.toContain('Cannot export `exports` field with')

    const rawStdout = stdout
    log.split('\n').forEach((line: string) => {
      expect(rawStdout).toContain(line.trim())
    })
  })
})
