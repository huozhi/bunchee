import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('cli', () => {
  it(`cli basic should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '-o', 'dist/hello.bundle.js'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['hello.bundle.js'])
  })

  it(`cli format should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '-f', 'cjs', '-o', 'dist/hello.cjs'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({ 'hello.cjs': 'exports.' })
  })

  it(`cli compress should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '-m', '-o', 'dist/hello.bundle.min.js'],
    })
    expect(out).toSucceed()
    expect(out.dist.read('hello.bundle.min.js')).not.toContain('sayHello')
  })

  it(`should output sourcemap when specify sourcemap option`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '--sourcemap', '-o', 'dist/hello.js'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistContent({ 'hello.js': 'sourceMappingURL' })
    expect(out).toHaveDistFiles(['hello.js.map'])
  })

  it(`should enable sourcemap when enable minify by default`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '-m', '--sourcemap', '-o', 'dist/hello.minify.js'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['hello.minify.js.map'])
    expect(out).toHaveDistContent({ 'hello.minify.js': 'sourceMappingURL' })
  })

  it(`should be able to opt out sourcemap when minify`, async () => {
    const out = await bunchee.run(__dirname, {
      args: ['hello.js', '-m', '--no-sourcemap', '-o', 'dist/hello.js'],
    })
    expect(out).toSucceed()
    expect(out).toHaveDistFiles(['hello.js'])
    expect(out.dist.exists('hello.js.map')).toBe(false)
  })
})
