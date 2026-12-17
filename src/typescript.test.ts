import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { parseJsonc, resolveTsConfig } from './typescript'

const root = mkdtempSync(join(tmpdir(), 'bunchee-tsconfig-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

let count = 0
function project(files: Record<string, string>): string {
  const dir = join(root, String(count++))
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), content)
  }
  return dir
}

function read(dir: string, name = 'tsconfig.json') {
  return resolveTsConfig(dir, join(dir, name))!
}

describe('parseJsonc', () => {
  it('ignores comments and trailing commas outside strings', () => {
    expect(
      parseJsonc(`{
        // line comment
        "a": "http://x/*not a comment*/", /* block */
        "b": [1, 2, /* c */ ],
        "c": { "d": "\\"//\\"", },
      }`),
    ).toEqual({ a: 'http://x/*not a comment*/', b: [1, 2], c: { d: '"//"' } })
  })
})

describe('resolveTsConfig', () => {
  it('merges extended configs, later ones winning', () => {
    const dir = project({
      'base.json':
        '{ "compilerOptions": { "target": "ES2020", "jsx": "preserve" } }',
      'strict.json':
        '{ "extends": "./base", "compilerOptions": { "esModuleInterop": true } }',
      'tsconfig.json':
        '{ "extends": ["./strict.json"], "compilerOptions": { "target": "ESNext" } }',
    })
    expect(read(dir).tsCompilerOptions).toMatchObject({
      target: 'ESNext',
      jsx: 'preserve',
      esModuleInterop: true,
    })
  })

  it('extends configs from packages', () => {
    const dir = project({
      'node_modules/@tsconfig/base/tsconfig.json':
        '{ "compilerOptions": { "declarationMap": true } }',
      'node_modules/shared/package.json': '{ "tsconfig": "./ts/config.json" }',
      'node_modules/shared/ts/config.json':
        '{ "compilerOptions": { "jsx": "react" } }',
      'tsconfig.json': '{ "extends": ["@tsconfig/base", "shared"] }',
    })
    expect(read(dir).tsCompilerOptions).toMatchObject({
      declarationMap: true,
      jsx: 'react',
    })
  })

  it('resolves paths from the config that sets them', () => {
    const dir = project({
      'configs/base.json':
        '{ "compilerOptions": { "baseUrl": "..", "paths": { "@/*": ["src/*"] } } }',
      'tsconfig.json': '{ "extends": "./configs/base.json" }',
    })
    const options = read(dir).tsCompilerOptions!
    expect(options.baseUrl).toBe(dir)
    expect(options.pathsBasePath).toBe(join(dir, 'configs'))
  })

  it('substitutes ${configDir} with the directory of the config read', () => {
    const dir = project({
      'node_modules/preset/tsconfig.json':
        '{ "compilerOptions": { "outDir": "${configDir}/out" }, "include": ["${configDir}/types"] }',
      'types/global.d.ts': 'declare const g: 1',
      'out/index.d.ts': 'export {}',
      'tsconfig.json': '{ "extends": "preset" }',
    })
    const options = read(dir)
    expect(options.tsCompilerOptions!.outDir).toBe(join(dir, 'out'))
    expect(options.declarationFiles!()).toEqual([
      join(dir, 'types/global.d.ts'),
    ])
  })

  it('finds the declaration files the config includes', () => {
    const dir = project({
      'src/index.ts': 'export {}',
      'src/env.d.ts': 'declare const env: 1',
      'src/legacy/old.d.ts': 'declare const old: 1',
      'dist/index.d.ts': 'export {}',
      'node_modules/pkg/index.d.ts': 'export {}',
      'typings/extra.d.mts': 'export {}',
      'tsconfig.json': `{
        "compilerOptions": { "outDir": "dist" },
        "include": ["src"],
        "exclude": ["src/legacy"],
        "files": ["typings/extra.d.mts"]
      }`,
    })
    expect(read(dir).declarationFiles!().sort()).toEqual([
      join(dir, 'src/env.d.ts'),
      join(dir, 'typings/extra.d.mts'),
    ])
  })

  it('includes everything but outDir and node_modules by default', () => {
    const dir = project({
      'env.d.ts': 'declare const env: 1',
      'lib/types.d.ts': 'export {}',
      'build/index.d.ts': 'export {}',
      'node_modules/pkg/index.d.ts': 'export {}',
      'tsconfig.json': '{ "compilerOptions": { "outDir": "./build" } }',
    })
    expect(read(dir).declarationFiles!().sort()).toEqual([
      join(dir, 'env.d.ts'),
      join(dir, 'lib/types.d.ts'),
    ])
  })
})
