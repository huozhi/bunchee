import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-ts-with-private-file', () => {
  const out = bunchee.once(__dirname, { args: ['prepare'] })
  it('should not expose private shared modules as exports', async () => {
    expect(out).toSucceed()
    const pkgJson = JSON.parse(out.read('package.json'))
    // Underscore-prefixed files and directories are shared modules, not entries.
    // Regression: `_shared.ts` and `lib/_helper.ts` used to be written out as
    // public subpath exports, since the ignore glob only matched directories.
    expect(Object.keys(pkgJson.exports).sort()).toEqual(['.', './lib/pub'])
  })
})
