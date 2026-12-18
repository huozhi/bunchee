import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('cli', () => {
  it(`cli external should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: [
        'with-externals.js',
        '-o',
        'dist/with-externals.bundle.js',
        '--external',
        '@huozhi/testing-package',
      ],
    })
    expect(out).toSucceed()
    const content = out.dist.read('with-externals.bundle.js')
    expect(content).not.toContain('@@test_expected_string@@')
    expect(content).toContain('bar-package')
  })

  it(`cli no-externals should work properly`, async () => {
    const out = await bunchee.run(__dirname, {
      args: [
        'with-externals.js',
        '--no-external',
        '-o',
        'dist/with-externals.bundle.js',
      ],
    })
    expect(out).toSucceed()
    const content = out.dist.read('with-externals.bundle.js')
    expect(content).toContain('@@test_expected_string@@')
    expect(content).toContain('bar-package')
  })
})
