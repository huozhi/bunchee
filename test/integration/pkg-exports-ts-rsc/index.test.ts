import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration pkg-exports-ts-rsc', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets for rsc condition with ts', async () => {
    expect(out).toHaveDistContent({
      './index.mjs': /const shared = true/,
      './react-server.mjs': /'react-server'/,
      './react-native.js': /'react-native'/,
      './index.d.ts': /declare const shared = true/,
      './api.mjs': `'./index.mjs'`,
      './api.react-server.mjs': (content) => {
        return (
          content.includes('api:react-server') &&
          content.includes('./index.mjs')
        )
      },
    })
  })
})
