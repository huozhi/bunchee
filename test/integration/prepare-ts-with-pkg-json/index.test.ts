import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-ts-with-pkg-json', () => {
  describe('with no exports', () => {
    const out = bunchee.once(__dirname, {
      args: ['prepare', '--cjs'],
      files: { 'package.json': { name: 'prepare-ts-with-pkg-json' } },
    })
    it('should contain output files', async () => {
      expect(out).toSucceed()
      const pkgJson = JSON.parse(out.read('package.json'))
      expect(pkgJson.files).toContain('dist')
      expect(pkgJson.type).toBeUndefined()
      expect(pkgJson.main).toBe('./dist/cjs/index.js')
      expect(pkgJson.module).toBeUndefined()
    })
  })

  describe('with existing exports', () => {
    const out = bunchee.once(__dirname, {
      args: ['prepare', '--cjs'],
      files: {
        'package.json': {
          name: 'prepare-ts-with-pkg-json',
          exports: {
            '.': {
              default: './dist/index.js',
            },
          },
        },
      },
    })
    it('should not override existing exports field', async () => {
      expect(out).toSucceed()
      const pkgJson = JSON.parse(out.read('package.json'))
      expect(pkgJson.files).toContain('dist')
      expect(pkgJson.type).toBeUndefined()
      expect(pkgJson.main).toBe('./dist/cjs/index.js')
      expect(pkgJson.module).toBeUndefined()
      expect(pkgJson.exports).toEqual({
        '.': {
          default: './dist/index.js',
        },
      })
    })
  })
})
