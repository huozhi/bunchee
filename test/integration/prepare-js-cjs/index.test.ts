import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-js-cjs', () => {
  const out = bunchee.once(__dirname, {
    args: ['prepare', '--cjs'],
    files: { 'package.json': { type: 'commonjs' } },
  })

  it('should contain correct files', async () => {
    expect(out).toSucceed()
    const pkgJson = JSON.parse(out.read('package.json'))
    expect(pkgJson.main).toBe('./dist/index.js')
    expect(pkgJson.module).toBeUndefined()
    expect(pkgJson.types).toBeFalsy()
    expect(pkgJson.files).toContain('dist')
    expect(pkgJson.bin).toBe('./dist/bin/index.js')
    expect(pkgJson.exports).toEqual({
      './foo': {
        import: './dist/foo.mjs',
        require: './dist/foo.js',
      },
      '.': {
        import: './dist/index.mjs',
        require: './dist/index.js',
      },
    })

    /*
      Discovered binaries entries:
        .: bin.js
      Discovered exports entries:
        ./foo: foo.js
        .    : index.js
      ✓ Configured `exports` in package.json
    */

    expect(out.stdout).toMatchInlineSnapshot(`
      "Discovered binaries entries:
        ./$binary: bin.js
      Discovered exports entries:
        ./foo: foo.js
        .    : index.js
      ✓ Configured \`exports\` in package.json
      "
    `)
  })
})
