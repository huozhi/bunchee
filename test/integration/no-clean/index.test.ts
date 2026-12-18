import { describe, expect, it } from 'vitest'
import fsp from 'fs/promises'
import { join } from 'path'
import {
  assertContainFiles,
  assertFilesContent,
  createJob,
} from '../../testing-utils'
import { existsSync } from 'fs'

async function seedDist(dir: string) {
  await fsp.mkdir(join(dir, 'dist'), { recursive: true })
  await fsp.writeFile(join(dir, 'dist', 'no-clean.json'), '{}')
}

describe('integration - no-clean flag', () => {
  const { distDir } = createJob({
    directory: __dirname,
    args: ['--no-clean'],
    beforeBuild: seedDist,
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
  const { distDir } = createJob({
    directory: __dirname,
    beforeBuild: seedDist,
  })

  it('should clean dist by default', async () => {
    expect(existsSync(join(distDir, 'no-clean.json'))).toBe(false)
    expect(existsSync(join(distDir, 'index.js'))).toBe(true)
  })
})
