import { describe, expect, it } from 'vitest'
import fs from 'fs'
import fsp from 'fs/promises'
import { join } from 'path'
import { copyFixture, runCli } from '../../testing-utils'

/** A copy of the fixture with its own package.json. */
async function fixtureWith(packageJson: object) {
  const dir = copyFixture(__dirname)
  await fsp.writeFile(join(dir, 'package.json'), JSON.stringify(packageJson))
  return dir
}

describe('cli', () => {
  it(`cli dts-bundle option should work properly`, async () => {
    const { code, distFile } = await runCli({
      directory: await fixtureWith({
        name: 'prepare-ts-with-pkg-json',
        devDependencies: { '@swc/types': '*' },
      }),
      args: ['./base.ts', '-o', 'dist/base.js', '--dts-bundle'],
    })
    const typeFile = distFile.replace('.js', '.d.ts')
    expect(fs.existsSync(typeFile)).toBe(true)
    expect(fs.readFileSync(typeFile, 'utf-8')).toContain('type ParserConfig =')
    expect(code).toBe(0)
  })

  it(`cli dts-bundle option should not bundle dts without dts-bundle`, async () => {
    const { code, distFile } = await runCli({
      directory: await fixtureWith({
        name: 'prepare-ts-with-pkg-json',
        devDependencies: { '@swc/types': '*' },
      }),
      args: ['./base.ts', '-o', 'dist/base.js'],
    })
    const typeFile = distFile.replace('.js', '.d.ts')
    expect(fs.existsSync(typeFile)).toBe(true)
    expect(fs.readFileSync(typeFile, 'utf-8')).toContain("from '@swc/types';")
    expect(code).toBe(0)
  })

  it(`cli dts-bundle option should not bundle dts from dependencies`, async () => {
    const { code, distFile } = await runCli({
      directory: await fixtureWith({
        name: 'prepare-ts-with-pkg-json',
        dependencies: { '@swc/types': '*' },
      }),
      args: ['./base.ts', '-o', 'dist/base.js'],
    })
    const typeFile = distFile.replace('.js', '.d.ts')
    expect(fs.existsSync(typeFile)).toBe(true)
    expect(fs.readFileSync(typeFile, 'utf-8')).toContain("from '@swc/types';")
    expect(code).toBe(0)
  })
})
