import fs from 'fs'
import path from 'path'
import { expect } from 'vitest'
import { type FixtureFiles, writeFixture } from './fixture'
import {
  executeBunchee,
  type ExecuteOptions,
  reportOutputOnFailure,
} from './shared'

/**
 * Builds a fixture written inline, inside a test:
 *
 * ```ts
 * const out = await buildFixture({
 *   'package.json': { type: 'module', exports: './dist/index.js' },
 *   'src/index.ts': `export const value = 1`,
 * })
 * expect(out.code).toBe(0)
 * expect(out.read('dist/index.js')).toContain('const value = 1')
 * ```
 *
 * Each call builds in a directory of its own, so one test file can hold any
 * number of variants.
 */
export async function buildFixture(
  files: FixtureFiles,
  { args = [], ...options }: ExecuteOptions & { args?: string[] } = {},
) {
  const dir = writeFixture(files, expect.getState().currentTestName)
  const result = await executeBunchee([...args, '--cwd', dir], options)
  reportOutputOnFailure(() => result)
  return {
    ...result,
    dir,
    distDir: path.join(dir, 'dist'),
    /** A file of the fixture, by its path in it. */
    read: (file: string) =>
      fs.readFileSync(path.join(dir, file), 'utf-8').replace(/\r\n/g, '\n'),
    exists: (file: string) => fs.existsSync(path.join(dir, file)),
    /** The files under `dist`, as sorted `/` paths. */
    distFiles: () => listFiles(path.join(dir, 'dist')),
  }
}

function listFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const file = path.join(dir, entry.name)
      return entry.isDirectory()
        ? listFiles(file, base)
        : [path.relative(base, file).split(path.sep).join('/')]
    })
    .sort()
}
