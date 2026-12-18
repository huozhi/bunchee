import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-js', () => {
  const out = bunchee.once(__dirname, {
    args: ['prepare'],
    files: { 'package.json': { type: 'commonjs' } },
  })

  it('should set type to module and use correct extensions', async () => {
    expect(out).toSucceed()
    const pkgJson = JSON.parse(out.read('package.json'))
    // Verify type is set to module
    expect(pkgJson.type).toBe('module')
    // With type: module, ESM uses .js, CJS uses .cjs
    expect(pkgJson.main).toBe('./dist/index.js')
    expect(pkgJson.module).toBeUndefined()
    expect(pkgJson.types).toBeFalsy()
    expect(pkgJson.files).toContain('dist')
    expect(pkgJson.bin).toBe('./dist/bin/index.js')
    expect(pkgJson.exports).toEqual({
      './foo': './dist/foo.js',
      '.': './dist/index.js',
    })

    // Verify additional setup for --esm
    expect(pkgJson.scripts).toEqual({
      build: 'bunchee',
      prepublishOnly: 'npm run build',
    })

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
