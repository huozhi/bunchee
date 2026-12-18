import { fork } from 'child_process'
import { readFile, writeFile } from 'fs/promises'
import path from 'path'
import { expect, it } from 'vitest'
import { removeDirectory } from '../../testing-utils'
import { copyFixture } from '../../testing-utils/fixture'

const dir = copyFixture(__dirname)
const shared = path.join(dir, 'src/shared.ts')
const declaration = path.join(dir, 'dist/index.d.ts')

let output = ''

/**
 * Waits until the declaration passes `check`. `retry`, when given, runs every
 * two seconds until then: the watcher starts watching a file only after the
 * build that read it, and a non-TTY run prints nothing when that is, so an
 * edit made too early is made again rather than missed.
 */
async function waitForDeclaration(
  check: (content: string) => boolean,
  retry?: () => Promise<void>,
) {
  const deadline = Date.now() + 30_000
  let nextRetry = Date.now() + 2_000
  while (Date.now() < deadline) {
    const content = await readFile(declaration, 'utf-8').catch(() => '')
    if (check(content)) return content
    if (retry && Date.now() >= nextRetry) {
      await retry()
      nextRetry = Date.now() + 2_000
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const content = await readFile(declaration, 'utf-8').catch(() => '')
  throw new Error(
    `Timed out waiting for ${declaration}:\n${content}\nOutput:\n${output}`,
  )
}

// The declaration of `value` is inferred from another module, so the edit has
// to rebuild the declarations, not only the JS.
it('rebuilds declarations when a source changes in watch mode', async () => {
  const original = await readFile(shared, 'utf-8')
  await removeDirectory(path.join(dir, 'dist'))
  const assetPath = process.env.POST_BUILD
    ? '../../../dist/bin/cli.js'
    : '../../../src/bin/index.ts'
  const ps = fork(path.resolve(__dirname, assetPath), ['--cwd', dir, '-w'], {
    execArgv: ['--import', 'tsx'],
    stdio: 'pipe',
  })
  ps.stdout?.on('data', (chunk) => (output += chunk))
  ps.stderr?.on('data', (chunk) => (output += chunk))
  try {
    const before = await waitForDeclaration((content) =>
      content.includes('name: string'),
    )
    expect(before).not.toContain('version')

    const edit = () =>
      writeFile(
        shared,
        `export const shared = { name: 'shared', version: 1 }\n`,
      )
    await edit()
    const after = await waitForDeclaration(
      (content) => content.includes('version: number'),
      edit,
    )
    expect(after).toContain('name: string')
  } finally {
    ps.kill('SIGTERM')
    await writeFile(shared, original)
  }
}, 60_000)
