import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration prepare-ts-cjs', () => {
  const out = bunchee.once(__dirname, { args: ['prepare', '--cjs'] })

  it('should contain files', async () => {
    expect(out).toSucceed()
    expect(out.exists('tsconfig.json')).toBe(true)

    const tsconfig = out.read('tsconfig.json')

    expect(tsconfig).toMatchInlineSnapshot(`
      "{
        "compilerOptions": {
          "target": "ES2022",
          "module": "ESNext",
          "moduleResolution": "bundler"
        },
        "include": [
          "src"
        ]
      }"
    `)

    const pkgJson = JSON.parse(out.read('package.json'))
    expect(pkgJson.files).toContain('dist')
    expect(pkgJson.bin).toEqual({
      cli: './dist/bin/cli.js',
      cmd: './dist/bin/cmd.js',
    })
    expect(pkgJson.type).toBe('module')
    expect(pkgJson.main).toBe('./dist/es/index.js')
    expect(pkgJson.module).toBeUndefined()
    expect(pkgJson.exports).toEqual({
      './foo': {
        import: {
          types: './dist/es/foo.d.ts',
          default: './dist/es/foo.js',
        },
        require: {
          types: './dist/cjs/foo.d.cts',
          default: './dist/cjs/foo.cjs',
        },
      },
      '.': {
        'react-server': './dist/es/index-react-server.mjs',
        import: {
          types: './dist/es/index.d.ts',
          default: './dist/es/index.js',
        },
        require: {
          types: './dist/cjs/index.d.cts',
          default: './dist/cjs/index.cjs',
        },
      },
    })

    /*
      Discovered binaries entries:
        ./cli: cli.ts
        ./cmd: cmd.ts
      Discovered exports entries:
        ./foo: foo.ts
        .    : index.react-server.ts
        .    : index.ts
      ✓ Configured `exports` in package.json
    */
    expect(out.stdout).toMatchInlineSnapshot(`
      "Detected using TypeScript but tsconfig.json is missing, created a tsconfig.json for you.
      Discovered binaries entries:
        ./cli: cli.ts
        ./cmd: cmd.ts
      Discovered exports entries:
        ./foo: foo.ts
        .    : index.react-server.ts
        .    : index.ts
      ✓ Configured \`exports\` in package.json
      "
    `)
  })
})
