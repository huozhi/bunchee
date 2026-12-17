import { beforeAll, describe, expect, it } from 'vitest'
import fsp from 'fs/promises'
import { join } from 'path'
import {
  assertContainFiles,
  assertFilesContent,
  createJob,
} from '../../testing-utils'
import { existsSync } from 'fs'

describe('integration - no-clean flag', () => {
  const distDir = join(__dirname, 'dist')
  beforeAll(async () => {
    await fsp.rm(distDir, { recursive: true, force: true })
    await fsp.mkdir(distDir)
    await fsp.writeFile(join(distDir, 'no-clean.json'), '{}')
  })

  createJob({
    directory: __dirname,
    args: ['--no-clean'],
  })

  it('should not clean dist with --no-clean flag', async () => {
    const distFiles = ['index.js', 'index.d.ts']
    await assertContainFiles(distDir, distFiles)
    await assertFilesContent(distDir, {
      // TypeScript 7 declares the arrow function as a function.
      'index.d.ts':
        /declare (const _default: \(\) => string|function _default\(\): string);/,
    })

    await assertContainFiles(distDir, distFiles.concat(['no-clean.json']))
  })
})

describe('integration - no-clean default', () => {
  const distDir = join(__dirname, 'dist')

  beforeAll(async () => {
    await fsp.rm(distDir, { recursive: true, force: true })
    await fsp.mkdir(distDir)
    await fsp.writeFile(join(distDir, 'no-clean.json'), '{}')
  })

  createJob({
    directory: __dirname,
  })

  it('should clean dist by default', async () => {
    expect(existsSync(join(distDir, 'no-clean.json'))).toBe(false)
    expect(existsSync(join(distDir, 'index.js'))).toBe(true)
  })
})
