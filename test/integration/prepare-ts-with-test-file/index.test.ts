import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-ts-with-test-file', () => {
  const out = bunchee.once(__dirname, { args: ['prepare'] })
  it('should contain files', async () => {
    expect(out).toSucceed()
    const pkgJson = JSON.parse(out.read('package.json'))
    expect(pkgJson.files).toContain('dist')
    expect(pkgJson.main).toBe('./dist/index.js')
    expect(pkgJson.module).toBeUndefined()
    expect(Object.keys(pkgJson.exports)).toEqual(['.'])
    expect(Object.keys(pkgJson.exports['.'])).not.toContain('./test')
  })
})
