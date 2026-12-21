import { describe, expect, it } from 'vitest'
import { fixture } from '../../testing-utils'

const code = `export const a = 1`

async function build(fields: object, sources: string[]) {
  const { stderr } = await fixture({
    'package.json': { name: 'missing', type: 'module', ...fields },
    ...Object.fromEntries(sources.map((file) => [file, code])),
  }).build()
  return stderr
}

const main = { '.': './dist/index.js' }

describe('integration - missing source hints', () => {
  it.each([
    [
      'a command outside src/bin',
      { exports: main, bin: { foo: './dist/cli.js' } },
      ['src/index.js', 'src/cli.js'],
      'bin "foo"  expected src/bin/foo.js, found src/cli.js: move it there',
    ],
    [
      'a named command in src/bin/index',
      { exports: main, bin: { foo: './dist/cli.js' } },
      ['src/index.js', 'src/bin/index.js'],
      'bin "foo"  expected src/bin/foo.js, found src/bin/index.js: move it there',
    ],
    [
      'an unnamed command',
      { bin: './dist/cli.js' },
      ['src/cli.js'],
      'bin  expected src/bin/index.js, found src/cli.js: move it there',
    ],
    [
      'the main export under another name',
      { exports: './dist/index.js' },
      ['src/main.js'],
      '"."  expected src/index.js, found src/main.js: move it there',
    ],
    [
      'sources outside src',
      { exports: './dist/index.js' },
      ['index.js'],
      '"."  expected src/index.js, found index.js: move it there',
    ],
    [
      'a file in another directory, spelled differently',
      { exports: { ...main, './date-picker': './dist/date-picker.js' } },
      ['src/index.js', 'src/ui/DatePicker.jsx'],
      '"./date-picker"  expected src/date-picker.jsx, found src/ui/DatePicker.jsx: move it there',
    ],
    [
      'several files with the name',
      { exports: { ...main, './a': './dist/a.js' } },
      ['src/index.js', 'src/x/a.js', 'src/y/a.js'],
      '"./a"  expected src/a.js, found src/x/a.js and src/y/a.js: move the right one there',
    ],
    [
      'nothing alike',
      { exports: { ...main, './a': './dist/a.js' } },
      ['src/index.js', 'src/b.js'],
      '"./a"  expected src/a.js\n',
    ],
    [
      'a wildcard without files',
      { exports: { ...main, './f/*': './dist/f/*.js' } },
      ['src/index.js'],
      '"./f/*"  no files match src/f/*',
    ],
    [
      'a static file that does not exist',
      { exports: { ...main, './data.json': './data.json' } },
      ['src/index.js'],
      '"./data.json"  ./data.json does not exist',
    ],
  ])('should explain %s', async (_, fields, sources, message) => {
    const stderr = await build(fields, sources)
    expect(stderr).toContain(message)
    // One warning about it is enough.
    expect(stderr).not.toContain('does not contain any entry files')
    expect(stderr).not.toContain('No build info')
  })

  it('should accept files that are published as they are', async () => {
    const stderr = await build(
      {
        exports: {
          ...main,
          './package.json': './package.json',
          './register': './register.js',
          './schema.json': './schema.json',
          './assets/*': './assets/*.js',
          './dist/*': './dist/*',
          './f/*': './dist/f/*.js',
        },
      },
      [
        'src/index.js',
        'src/f/a.js',
        'register.js',
        'schema.json',
        'assets/x.js',
      ],
    )
    expect(stderr).not.toContain('no source file')
  })
})
