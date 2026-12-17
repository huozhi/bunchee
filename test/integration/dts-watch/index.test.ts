import { fork } from 'child_process'
import { readFile, writeFile } from 'fs/promises'
import path from 'path'
import { expect, it } from 'vitest'
import { removeDirectory } from '../../testing-utils'

const dir = __dirname
const shared = path.join(dir, 'src/shared.ts')
const declaration = path.join(dir, 'dist/index.d.ts')

let output = ''

async function waitForDeclaration(check: (content: string) => boolean) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const content = await readFile(declaration, 'utf-8').catch(() => '')
    if (check(content)) return content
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

    await writeFile(
      shared,
      `export const shared = { name: 'shared', version: 1 }\n`,
    )
    const after = await waitForDeclaration((content) =>
      content.includes('version: number'),
    )
    expect(after).toContain('name: string')
  } finally {
    ps.kill('SIGTERM')
    await writeFile(shared, original)
  }
}, 60_000)
