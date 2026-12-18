import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

const files = {
  'package.json': {
    name: 'dts-import-attributes',
    type: 'module',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    },
  },
  'tsconfig.json': {
    compilerOptions: {
      target: 'es2022',
      module: 'esnext',
      moduleResolution: 'bundler',
      strict: true,
      skipLibCheck: true,
    },
  },
  'src/modules.d.ts': `
declare module '*.css' {
  const sheet: CSSStyleSheet
  export default sheet
}
declare module '*.svg' {
  const url: string
  export default url
}
`,
  // Written by hand: TypeScript before 7.1 drops import attributes from the
  // declarations it emits, so they are tested where every version keeps them.
  'src/sheet.d.ts': `
import type sheet from './styles.css' with { type: 'css' }
export type { default as Sheet } from './styles.css' with { type: 'css' }
export type Styled = { sheet: typeof sheet }
`,
  'src/styles.css': `.root {}\n`,
  'src/icon.svg': `<svg xmlns="http://www.w3.org/2000/svg"/>\n`,
  'src/index.ts': `
export type { Sheet, Styled } from './sheet'
export type { default as Icon } from './icon.svg'
export const value: number = 1
`,
}

describe('integration - dts-import-attributes', () => {
  it('keeps imports of files typed by ambient modules, with their attributes', async () => {
    const out = await bunchee.run(files)
    expect(out).toSucceed()
    expect(out).toHaveDistContent({
      'index.d.ts': (declarations) =>
        declarations.includes(
          `import sheet from './styles.css' with { type: "css" };`,
        ) &&
        declarations.includes(
          `export { default as Sheet } from './styles.css' with { type: "css" };`,
        ) &&
        declarations.includes(`export { default as Icon } from './icon.svg';`),
    })
    expect(out.dist.read('index.d.ts')).not.toContain('assert')
  })
})
