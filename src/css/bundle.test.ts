import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { bundleCss, minifyCss } from './bundle'

let dir: string | undefined
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

function bundle(files: Record<string, string>, warnings: string[] = []) {
  dir = mkdtempSync(path.join(tmpdir(), 'bunchee-css-'))
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), content)
  }
  return bundleCss(path.join(dir, 'index.css'), {
    resolvePackage: () => undefined,
    onFile() {},
    warn: (message) => warnings.push(message),
  })
}

describe('bundleCss', () => {
  it('inlines every way to write an import', () => {
    expect(
      bundle({
        'index.css': `@charset "utf-8";
/* head */
@import './a.css';
@import "b.css";
@import url(./c.css);
@import url("d.css");
.index {}`,
        'a.css': '.a {}',
        'b.css': '.b {}',
        'c.css': '.c {}',
        'd.css': '.d {}',
      }),
    ).toBe('.a {}\n.b {}\n.c {}\n.d {}\n/* head */\n.index {}\n')
  })

  it('ignores imports in comments and after other rules', () => {
    const css = `/* @import './nope.css'; */\n.a {}\n@import './nope.css';\n`
    expect(bundle({ 'index.css': css })).toBe(css)
  })

  it('wraps an import in its conditions', () => {
    expect(
      bundle({
        'index.css': `@import './a.css' layer(ui) supports(display: grid) screen and (width > 1px);\n@import './a.css' layer;`,
        'a.css': '.a {}',
      }),
    ).toBe(
      '@layer ui {\n@supports (display: grid) {\n@media screen and (width > 1px) {\n.a {}\n}\n}\n}\n@layer {\n.a {}\n}\n',
    )
  })

  it('keeps package and remote imports first, after the layer order', () => {
    expect(
      bundle({
        'index.css': `@layer base, ui;\n@import './a.css';\n@import 'pkg/x.css' layer(base);\n@import url(https://x.y/z.css);\n.index {}`,
        'a.css': '.a {}',
      }),
    ).toBe(
      '@layer base, ui;\n@import "pkg/x.css" layer(base);\n@import "https://x.y/z.css";\n.a {}\n.index {}\n',
    )
  })

  it('writes a file imported twice where it applies, and ends cycles', () => {
    expect(
      bundle({
        'index.css': `@import './a.css';\n@import './b.css';\n.index {}`,
        'a.css': `@import './shared.css';\n.a {}`,
        'b.css': `@import './shared.css';\n@import './index.css';\n.b {}`,
        'shared.css': '.shared {}',
      }),
    ).toBe('.a {}\n.shared {}\n.b {}\n.index {}\n')
  })

  it('fails for a relative import that does not exist', () => {
    expect(() => bundle({ 'index.css': `@import './nope.css';` })).toThrow(
      'Could not resolve "./nope.css"',
    )
  })

  it('leaves urls that are not files, and warns about missing ones', () => {
    const css = `.a { background: url(data:image/png;base64,AA==), url(#id), url(/x.png), url("./nope.png"); content: "url(./no.png)" }\n`
    const warnings: string[] = []
    expect(bundle({ 'index.css': css }, warnings)).toBe(css)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('./nope.png')
  })
})

describe('minifyCss', () => {
  it('keeps modern syntax', () => {
    expect(
      minifyCss(`/* drop */ /*! keep */
@theme { --x: oklch(0.7 0.1 200); }
.a {
  color: red;
  &:hover , .b & { width: calc(100% - (2 * 1px)); }
}
@container (width > 400px) { .c :is(.d) + .e { content: "a  ;  b"; } }`),
    ).toBe(
      '/*! keep */ @theme{--x: oklch(0.7 0.1 200)}.a{color: red;&:hover,.b &{width: calc(100% - (2 * 1px))}}@container (width > 400px){.c :is(.d) + .e{content: "a  ;  b"}}',
    )
  })

  it('does not turn a comment into a descendant selector', () => {
    expect(minifyCss('.a/* x */.b { }')).toBe('.a/**/.b{}')
  })
})
