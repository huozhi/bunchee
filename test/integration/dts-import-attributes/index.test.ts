import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { createJob } from '../../testing-utils'

describe('integration - dts-import-attributes', () => {
  const { distDir } = createJob({
    directory: __dirname,
  })

  it('keeps imports of files typed by ambient modules, with their attributes', () => {
    const declarations = readFileSync(join(distDir, 'index.d.ts'), 'utf-8')
    expect(declarations).toContain(
      `import sheet from './styles.css' with { type: "css" };`,
    )
    expect(declarations).toContain(
      `export { default as Sheet } from './styles.css' with { type: "css" };`,
    )
    expect(declarations).toContain(
      `export { default as Icon } from './icon.svg';`,
    )
    expect(declarations).not.toContain('assert')
  })

  it('builds the JavaScript for an es2026 target', () => {
    expect(readFileSync(join(distDir, 'index.js'), 'utf-8')).toContain(
      'const value = 1',
    )
  })
})
