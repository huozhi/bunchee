import { randomBytes } from 'crypto'
import fs from 'fs'
import path from 'path'
import { expect } from 'vitest'

/**
 * Fixtures are never built where they are checked in. Each build gets a copy
 * under `test/.tmp`, so a run cannot change, leave behind or delete anything
 * in the repository, and fixture files that look generated (a tsconfig.json,
 * a hand-written `.d.ts`) are committed like any other file.
 *
 * The copy sits as deep in the repository as the fixture does
 * (`test/integration/<name>` → `test/.tmp/<name>-<id>`), so module resolution
 * still finds the repository's `node_modules`, and a path that leaves the
 * fixture with `../..` still ends in the same place.
 */

const TEST_ROOT = path.resolve(__dirname, '..')
export const FIXTURE_TMP_ROOT = path.join(TEST_ROOT, '.tmp')

/** Not copied: output of earlier in-place runs, snapshots, and the tests. */
const SKIPPED_DIRS = new Set(['dist', '.git', '__snapshot__', '__snapshots__'])
const isTestFile = (name: string) => /\.test\.[cm]?[jt]sx?$/.test(name)

/** Copies made by the test file running in this worker, removed after it. */
const copies = new Set<string>()

/** A new directory's path under test/.tmp; not created yet. */
function reserveFixtureDir(name: string) {
  const id = randomBytes(4).toString('hex')
  return path.join(FIXTURE_TMP_ROOT, `${name.replace(/[^\w.-]+/g, '-')}-${id}`)
}

function newFixtureDir(name: string) {
  const dir = reserveFixtureDir(name)
  fs.mkdirSync(dir, { recursive: true })
  copies.add(dir)
  return dir
}

/**
 * Copies a fixture directory and returns the copy. `node_modules` in a
 * fixture, a dependency it ships, is linked rather than copied.
 */
export function copyFixture(source: string): string {
  return copyFixtureTo(source, newFixtureDir(path.basename(source)))
}

function copyFixtureTo(source: string, target: string): string {
  copies.add(target)
  fs.cpSync(source, target, {
    recursive: true,
    filter(src, dest) {
      if (src === source) return true
      const name = path.basename(src)
      if (name === 'node_modules') {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.symlinkSync(src, dest, 'junction')
        return false
      }
      return !SKIPPED_DIRS.has(name) && !isTestFile(name)
    },
  })
  return target
}

/**
 * The copy to build for `directory`, a fixture under `test/`. A directory inside the running test
 * file's own (a package of a monorepo fixture) is built in a copy of the whole
 * test directory, so what it shares with its siblings comes along.
 */
export function copyForBuild(directory: string): string {
  const { dir, create } = planCopyForBuild(directory)
  create()
  return dir
}

/**
 * As `copyForBuild`, with the copy made only on `create()`: a test file
 * declares its build while vitest collects it, and a skipped file never runs
 * the build, nor the cleanup after it.
 */
export function planCopyForBuild(directory: string): {
  dir: string
  create: () => void
} {
  // A directory outside the test tree is one the test made for itself, such
  // as in the system's temp directory: already isolated, and possibly placed
  // there to be out of reach of the repository's node_modules.
  const inPlace = { dir: directory, create() {} }
  if (!directory.startsWith(TEST_ROOT + path.sep)) return inPlace
  // Already a copy, made by the test to change it before the build.
  if (directory.startsWith(FIXTURE_TMP_ROOT + path.sep)) return inPlace
  const testPath = expect.getState().testPath
  const testDir = testPath && path.dirname(path.resolve(testPath))
  const root =
    testDir &&
    testDir !== TEST_ROOT &&
    (directory === testDir || directory.startsWith(testDir + path.sep))
      ? testDir
      : directory
  const target = reserveFixtureDir(path.basename(root))
  return {
    dir: path.join(target, path.relative(root, directory)),
    create: () => void copyFixtureTo(root, target),
  }
}

export type FixtureFiles = Record<string, string | object>

/**
 * Writes a fixture from file contents, keyed by path. An object is written as
 * JSON, for package.json and tsconfig.json.
 */
export function writeFixture(files: FixtureFiles, name = 'inline'): string {
  const dir = newFixtureDir(name)
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(
      target,
      typeof content === 'string'
        ? content
        : JSON.stringify(content, null, 2) + '\n',
    )
  }
  return dir
}

/** Removes the copies made so far, unless TEST_NOT_CLEANUP is set. */
export function removeFixtureCopies() {
  if (process.env.TEST_NOT_CLEANUP) {
    for (const dir of copies) console.log(`Kept fixture copy: ${dir}`)
  } else {
    for (const dir of copies) fs.rmSync(dir, { recursive: true, force: true })
  }
  copies.clear()
}
