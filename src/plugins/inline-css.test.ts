import { expect, test } from 'vitest'
import { rollup } from 'rollup'
import vm from 'vm'
import { inlineCss, insertCssHelper } from './inline-css'

test.each([false, true])(
  'injects the CSS helper only in chunks containing CSS (shared: %s)',
  async (shared) => {
    const modules: Record<string, string> = {
      '/a.js': "import '/style.css'; export const a = 1",
      '/b.js': `${shared ? "import '/style.css';" : ''} export const b = 2`,
      '/style.css': 'body { color: red }',
    }
    const bundle = await rollup({
      input: { a: '/a.js', b: '/b.js' },
      plugins: [
        {
          name: 'fixture',
          resolveId(id) {
            return id in modules ? id : null
          },
          load(id) {
            return modules[id]
          },
        },
        inlineCss({}),
      ],
    })
    try {
      for (const format of ['es', 'cjs'] as const) {
        const { output } = await bundle.generate({ format })
        let helperCount = 0
        for (const chunk of output) {
          if (chunk.type !== 'chunk') continue
          const containsCss = '/style.css' in chunk.modules
          expect(chunk.code.includes('function __insertCSS')).toBe(containsCss)
          if (containsCss) {
            expect(chunk.code).toContain('__insertCSS("body{color: red}")')
            helperCount++
          }
        }
        expect(helperCount).toBe(1)
      }
    } finally {
      await bundle.close()
    }
  },
)

/**
 * A minimal fake DOM. Each `insert` redeclares and runs the injected helper,
 * like a bundle evaluated again in the same document.
 */
function fakePage({ constructable }: { constructable: boolean }) {
  const styleTags: { children: string[] }[] = []
  class FakeSheet {
    text = ''
    replaceSync(text: string) {
      this.text = text
    }
  }
  const document: Record<string, any> = {
    head: {
      appendChild: (node: { children: string[] }) => styleTags.push(node),
      getElementsByTagName: () => styleTags,
    },
    createElement: () => ({
      children: [] as string[],
      appendChild(text: string) {
        this.children.push(text)
      },
    }),
    createTextNode: (text: string) => text,
  }
  if (constructable) document.adoptedStyleSheets = Object.freeze([])
  const context = vm.createContext({
    document,
    CSSStyleSheet: constructable ? FakeSheet : undefined,
  })
  return {
    run(script: string) {
      vm.runInContext(script, context)
    },
    insert(code: string) {
      this.run(
        `${insertCssHelper}\n__insertCSS(${JSON.stringify(code)}, ${JSON.stringify(code)})`,
      )
    },
    removeAll() {
      styleTags.length = 0
      if (constructable) document.adoptedStyleSheets = Object.freeze([])
    },
    read() {
      return {
        adopted: (document.adoptedStyleSheets ?? []).map(
          (sheet: FakeSheet) => sheet.text,
        ),
        styleTags: styleTags.map((tag) => tag.children.join('')),
      }
    },
  }
}

/** Runs the injected helper once per entry in `codes` on one fake page. */
function insertCss(
  codes: string[],
  { constructable }: { constructable: boolean },
) {
  const page = fakePage({ constructable })
  codes.forEach((code) => page.insert(code))
  return page.read()
}

test('adopts a constructable stylesheet, which CSP style-src does not block', () => {
  expect(insertCss(['a{color:red}'], { constructable: true })).toEqual({
    adopted: ['a{color:red}'],
    styleTags: [],
  })
})

test('falls back to a <style> element without adoptedStyleSheets', () => {
  expect(insertCss(['a{color:red}'], { constructable: false })).toEqual({
    adopted: [],
    styleTags: ['a{color:red}'],
  })
})

test('falls back to a <style> element for @import, which replaceSync drops', () => {
  const code = '@import url(x.css);a{color:red}'
  expect(insertCss([code], { constructable: true })).toEqual({
    adopted: [],
    styleTags: [code],
  })
})

test.each([
  ['an adopted stylesheet', 'a{color:red}', true],
  ['a <style> element', 'a{color:red}', false],
  ['an @import <style> element', '@import url(x.css);a{color:red}', true],
] as const)(
  'applies the same CSS once when the bundle is evaluated again (%s)',
  (_, code, constructable) => {
    expect(insertCss([code, code, code], { constructable })).toEqual(
      insertCss([code], { constructable }),
    )
  },
)

test.each([true, false])(
  'applies each distinct CSS string (constructable: %s)',
  (constructable) => {
    const { adopted, styleTags } = insertCss(
      ['a{color:red}', 'b{color:blue}'],
      { constructable },
    )
    expect(constructable ? adopted : styleTags).toEqual([
      'a{color:red}',
      'b{color:blue}',
    ])
  },
)

test.each([true, false])(
  'applies the CSS again once it has been removed (constructable: %s)',
  (constructable) => {
    const page = fakePage({ constructable })
    page.insert('a{color:red}')
    page.removeAll()
    page.insert('a{color:red}')
    expect(page.read()).toEqual(insertCss(['a{color:red}'], { constructable }))
  },
)

test.each([true, false])(
  'preserves cascade order across independent bundles (constructable: %s)',
  async (constructable) => {
    const page = fakePage({ constructable })
    const red = 'a{color:red}'
    const blue = 'a{color:#00f}'
    async function build(
      packageName: string | undefined,
      file: string,
      css: string,
    ) {
      const bundle = await rollup({
        input: file,
        plugins: [
          { name: 'fixture', resolveId: () => file, load: () => css },
          inlineCss({ cwd: '/src', packageName }),
        ],
      })
      try {
        const { output } = await bundle.generate({ format: 'es' })
        return output[0].code
      } finally {
        await bundle.close()
      }
    }
    const a = await build('a', '/src/style.css', red)
    const b = await build('b', '/src/style.css', blue)
    const c = await build('c', '/src/style.css', red)
    const sibling = await build('a', '/src/other.css', red)
    const anonymous = await build(undefined, '/src/style.css', red)
    for (const script of [a, b, c, a, sibling, anonymous, anonymous])
      page.run(script)
    const { adopted, styleTags } = page.read()
    expect(constructable ? adopted : styleTags).toEqual([
      red,
      blue,
      red,
      red,
      red,
      red,
    ])
  },
)
