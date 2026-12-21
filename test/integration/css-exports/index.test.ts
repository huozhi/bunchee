import { describe, expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

const pkg = (exports: object | string, fields: object = {}) => ({
  name: 'css-exports',
  type: 'module',
  exports,
  ...fields,
})

describe('integration css-exports', () => {
  it('should build CSS exports next to JavaScript ones', async () => {
    const fx = fixture({
      'package.json': pkg({
        '.': './dist/index.js',
        './style.css': './dist/style.css',
        './button': {
          style: './dist/button/button.css',
          default: './dist/button/index.js',
        },
        './themes/*.css': './dist/themes/*.css',
      }),
      'src/index.js': `export const a = 1`,
      'src/style.css': `@import './base.css';\n.style { &:hover { background: url(./img/dot.svg?x#y) } }`,
      'src/base.css': `.base { color: red }`,
      'src/img/dot.svg': `<svg/>`,
      'src/button/index.js': `export const b = 1`,
      'src/button/index.css': `.button { color: red }`,
      'src/themes/dark.css': `.dark { color: red }`,
      'src/themes/light.css': `.light { color: red }`,
    })
    const { code, stdout, stderr } = await fx.build()
    expect(code).toBe(0)
    expect(stderr).toBe('')
    const svg = fx.files().find((file) => file.endsWith('.svg'))!
    expect(svg).toMatch(/^dot-\w{8}\.svg$/)
    expect(fx.files()).toEqual(
      [
        'button/button.css',
        'button/index.js',
        'index.js',
        'style.css',
        'themes/dark.css',
        'themes/light.css',
        svg,
      ].sort(),
    )
    expect(fx.read('dist/style.css')).toBe(
      `.base { color: red }\n.style { &:hover { background: url("./${svg}?x#y") } }\n`,
    )
    expect(stdout).toMatch(/\.\/style\.css\s+dist\/style\.css\s+\d+ B/)
    expect(stdout).toContain('dist/themes/dark.css')
  })

  it('should build a package of only CSS, minified', async () => {
    const fx = fixture({
      'package.json': pkg({ './style.css': './dist/style.css' }),
      'src/style.css': `.a {\n  color: red;\n}\n`,
    })
    const { code, stderr } = await fx.build({ args: ['--minify'] })
    expect(code).toBe(0)
    expect(stderr).toBe('')
    expect(fx.files()).toEqual(['style.css'])
    expect(fx.read('dist/style.css')).toBe('.a{color: red}')
  })

  it('should keep declared packages as imports and inline the others', async () => {
    const fx = fixture({
      'package.json': pkg(
        { './style.css': './dist/style.css' },
        { peerDependencies: { tailwindcss: '*' } },
      ),
      'node_modules/dev-css/package.json': { name: 'dev-css' },
      'node_modules/dev-css/reset.css': `.reset {}`,
      'src/style.css': `@import 'tailwindcss';\n@import 'dev-css/reset.css';\n@import 'missing-css';\n@theme { --color-x: red }`,
    })
    const { code, stderr } = await fx.build()
    expect(code).toBe(0)
    expect(stderr).toContain(
      'Could not find a CSS file for "missing-css", imported by src/style.css',
    )
    expect(stderr).not.toContain('"tailwindcss"')
    expect(fx.read('dist/style.css')).toBe(
      `@import "tailwindcss";\n@import "missing-css";\n.reset {}\n@theme { --color-x: red }\n`,
    )
  })

  it('should warn about a missing source and dropped side effects', async () => {
    const { code, stderr } = await fixture({
      'package.json': pkg(
        {
          './style.css': './dist/style.css',
          './nope.css': './dist/nope.css',
        },
        { sideEffects: false },
      ),
      'src/style.css': `.a {}`,
    }).build()
    expect(code).toBe(0)
    expect(stderr).toContain('missing source files:\n⨯ ./nope.css')
    expect(stderr).toContain('"sideEffects" in package.json lets bundlers drop')
  })

  it('should fail for an import that does not exist', async () => {
    const { code, stderr } = await fixture({
      'package.json': pkg({ './style.css': './dist/style.css' }),
      'src/style.css': `@import './nope.css';`,
    }).build()
    expect(code).toBe(1)
    expect(stderr).toContain('Could not resolve "./nope.css"')
  })

  it('should keep modern CSS and inline imports in JavaScript', async () => {
    const fx = fixture({
      'package.json': pkg('./dist/index.js', {
        dependencies: { 'dep-css': '*' },
      }),
      'node_modules/dep-css/package.json': { name: 'dep-css' },
      'node_modules/dep-css/a.css': `.dep {}`,
      'src/index.js': `import './style.css'\nexport const a = 1`,
      'src/style.css': `@import './base.css';\n@import 'dep-css/a.css';\n.a { &:hover { color: red } }\n@container (width > 1px) { .a { color: blue } }`,
      'src/base.css': `.base { background: url(./x.png) }`,
    })
    const { code, stderr } = await fx.build()
    expect(code).toBe(0)
    expect(stderr).toBe('')
    expect(fx.read('dist/index.js')).toContain(
      '.base{background: url(./x.png)}.dep{}.a{&:hover{color: red}}@container (width > 1px){.a{color: blue}}',
    )
  })

  it('should build CSS exports with --unbundle', async () => {
    const fx = fixture({
      'package.json': pkg({
        '.': './dist/index.js',
        './style.css': './dist/style.css',
      }),
      'src/index.js': `export const a = 1`,
      'src/style.css': `.a {}`,
    })
    const { code } = await fx.build({ args: ['--unbundle'] })
    expect(code).toBe(0)
    expect(fx.files()).toEqual(['index.js', 'style.css'])
  })
})
