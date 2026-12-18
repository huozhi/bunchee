import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - cli entry next to src/index', () => {
  it('builds only the given entry with -o', async () => {
    const out = await bunchee.run(__dirname, {
      args: ['./src/foo.ts', '-o', './dist/foo.js'],
    })
    expect(out).toSucceed()
    expect(out.dist.files()).toEqual(['foo.d.ts', 'foo.js'])
    expect(out).toHaveDistContent({
      'foo.js': /'shared'[^]*'foo '/,
      'foo.d.ts': 'declare const foo: string',
    })
    expect(out.stderr).not.toContain('missing source files')
  })

  it('builds the given entry as the main export without -o', async () => {
    const out = await bunchee.run(__dirname, { args: ['./src/foo.ts'] })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({
      'index.js': 'foo ',
      'index.d.ts': 'declare const foo: string',
      'lite.js': 'lite',
    })
  })

  it('keeps the output of each condition when there is no src/index', async () => {
    const out = await bunchee.run(
      {
        'package.json': {
          name: 'cli-entry-conditions',
          type: 'module',
          exports: {
            types: './dist/index.d.ts',
            'react-server': './dist/index.react-server.js',
            import: './dist/index.js',
            require: './dist/index.cjs',
          },
        },
        'tsconfig.json': {},
        'src/index.react-server.ts': `export const server: string = 'server'`,
        'src/foo.ts': `export const foo: string = 'foo'`,
      },
      { args: ['./src/foo.ts'] },
    )
    expect(out).toSucceed()
    expect(out).toHaveDistContent({
      'index.d.ts': 'declare const foo: string',
      'index.js': 'export { foo }',
      'index.cjs': 'exports.foo = foo',
      'index.react-server.js': 'server',
    })
  })
})
