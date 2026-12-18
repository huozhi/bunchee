import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-no-src', () => {
  const out = bunchee.once(__dirname, { args: ['prepare'] })

  it('should create src/index.ts and initialize package.json', async () => {
    expect(out).toSucceed()
    expect(out.exists('src/index.ts')).toBe(true)
    expect(out.exists('tsconfig.json')).toBe(true)

    // Verify src/index.ts was created
    const indexContent = out.read('src/index.ts')
    expect(indexContent).toMatchInlineSnapshot(`
      "export function index() {
        return 'index'
      }
      "
    `)

    const pkgJson = JSON.parse(out.read('package.json'))

    // Should have files field with dist
    expect(pkgJson.files).toEqual(['dist'])

    // Should have type: 'module' (ESM-first default)
    expect(pkgJson.type).toBe('module')

    // Should have bunchee in devDependencies
    expect(pkgJson.devDependencies).toEqual({
      bunchee: 'latest',
    })

    // Should have ESM-only exports configured for index.ts
    expect(pkgJson.exports).toEqual({
      '.': {
        types: './dist/index.d.ts',
        default: './dist/index.js',
      },
    })

    // Should have main and types fields (no module in ESM-first)
    expect(pkgJson.main).toBe('./dist/index.js')
    expect(pkgJson.types).toBe('./dist/index.d.ts')
    expect(pkgJson.module).toBeUndefined()

    // Should not have bin
    expect(pkgJson.bin).toBeUndefined()

    // Should show discovered exports in stdout
    expect(out.stdout).toContain('Discovered exports entries:')
    expect(out.stdout).toContain('index.ts')
    expect(out.stdout).toContain('Configured `exports` in package.json')
  })
})
