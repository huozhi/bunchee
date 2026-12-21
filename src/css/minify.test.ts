import { globSync, readFileSync } from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { tokenize } from '@csstools/css-tokenizer'
import { describe, expect, it } from 'vitest'
import { minifyCss } from './minify'

const PUNCTUATION = /^[{};,]$/

/**
 * What must survive: every token as written, and every whitespace that is not
 * next to punctuation. Comments, and the last semicolon of a block, may go.
 */
function meaning(css: string): string[] {
  const texts = tokenize({ css })
    .filter(([type]) => type !== 'comment' && type !== 'EOF-token')
    .map(([type, text]) => (type === 'whitespace-token' ? ' ' : text))
    .filter((text, index, all) => text !== ' ' || all[index - 1] !== ' ')
  return texts
    .filter((text, index) => {
      if (text !== ' ') return true
      const before = texts[index - 1]
      const after = texts[index + 1]
      if (before === undefined || after === undefined) return false
      if (PUNCTUATION.test(before)) return false
      return before === ':' || !PUNCTUATION.test(after)
    })
    .filter((text, index, all) => text !== ';' || all[index + 1] !== '}')
}

function expectSameMeaning(css: string) {
  const minified = minifyCss(css)
  if (minified !== css) expect(meaning(minified)).toEqual(meaning(css))
  expect(minifyCss(minified)).toBe(minified)
}

describe('minifyCss', () => {
  it('keeps syntax it knows nothing about', () => {
    expect(
      minifyCss(`/* drop */ /*! keep */
@theme { --x: oklch(0.7 0.1 200); }
.a {
  color: red;
  &:hover , .b & { width: calc(100% - (2 * 1px)); }
}
@container (width > 400px) { .c :is(.d) + .e { content: "a  ;  b"; } }
@future-rule foo  bar { baz }`),
    ).toBe(
      '/*! keep */ @theme{--x: oklch(0.7 0.1 200)}.a{color: red;&:hover,.b &{width: calc(100% - (2 * 1px))}}@container (width > 400px){.c :is(.d) + .e{content: "a  ;  b"}}@future-rule foo bar{baz}',
    )
  })

  it.each([
    ['an escaped space', String.raw`.a\ {color:red}`],
    ['escaped quotes', String.raw`.a\"b{color:red}.c\"d{color:blue}`],
    ['an escape in a url', String.raw`.a{background:url(a\ b.png)}`],
    ['an empty custom property', `.a{--x: ;color:red}`],
    ['a comment between tokens', `.a{margin:1px/**/2px}`],
    ['a comment inside a url', `.a{background:url(//x.y/*/z.png)}`],
    ['a comment inside a string', `.a{content:"/* no */ ; }"}`],
    ['a string that never ends', `.a{color:"bad\n; }  .b{c:d}`],
    ['a comment that never ends', `.a { color: red } /* end`],
  ])('leaves %s alone', (_, css) => {
    expect(minifyCss(css)).toBe(css)
  })

  it('keeps the meaning of real stylesheets', () => {
    const root = path.dirname(
      createRequire(import.meta.url).resolve('tailwindcss/package.json'),
    )
    const files = globSync('**/*.css', { cwd: root })
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      expectSameMeaning(readFileSync(path.join(root, file), 'utf-8'))
    }
  })

  it('keeps the meaning of random input', () => {
    const parts =
      String.raw`.a|{|}|;|,| |  |/* c */|/*! k */|\ |\,|\"|"s , ; }"|'q /* */'|url(x y)|url( "a b" )|url(a;b,c)|--x:|:|color|red|(|)|@media|calc(1px + 2px)|>|+|!important|#fff|\31 |url(|"|/|*|-|1px`
        .split('|')
        .concat('\n')
    // Seeded, so that a failure can be repeated.
    let seed = 7
    const random = (max: number) =>
      (seed = (seed * 1103515245 + 12345) % 2147483648) % max
    for (let run = 0; run < 20000; run++) {
      let css = ''
      for (let count = 2 + random(9); count > 0; count--) {
        css += parts[random(parts.length)]
      }
      expectSameMeaning(css)
    }
  })
})
