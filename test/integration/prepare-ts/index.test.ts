import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-ts', () => {
  const out = bunchee.once(__dirname, {
    args: ['prepare'],
    files: { 'package.json': { type: 'commonjs' } },
  })

  it('should set type to module and use correct exports pattern with types', async () => {
    expect(out).toSucceed()
    expect(out.exists('tsconfig.json')).toBe(true)
    const pkgJson = JSON.parse(out.read('package.json'))
    // Verify type is set to module (ESM-first default)
    expect(pkgJson.type).toBe('module')
    // With type: module and TypeScript, ESM uses .js, types use .d.ts
    expect(pkgJson.main).toBe('./dist/index.js')
    expect(pkgJson.module).toBeUndefined()
    expect(pkgJson.types).toBe('./dist/index.d.ts')
    expect(pkgJson.files).toContain('dist')
    expect(pkgJson.bin).toBe('./dist/bin/index.js')
    expect(pkgJson.exports).toEqual({
      './foo': {
        types: './dist/foo.d.ts',
        default: './dist/foo.js',
      },
      '.': {
        types: './dist/index.d.ts',
        default: './dist/index.js',
      },
    })

    // Verify build scripts are added by default
    expect(pkgJson.scripts).toEqual({
      build: 'bunchee',
      prepublishOnly: 'npm run build',
    })

    expect(out.stdout).toMatchInlineSnapshot(`
      "Detected using TypeScript but tsconfig.json is missing, created a tsconfig.json for you.
      Discovered binaries entries:
        ./$binary: bin.ts
      Discovered exports entries:
        ./foo: foo.ts
        .    : index.ts
      ✓ Configured \`exports\` in package.json
      "
    `)
  })
})
