import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - tsconfig-override - default', () => {
  const out = bunchee.once(__dirname)

  it('should use es5 output in build without override', async () => {
    expect(out).toHaveDistContent({
      ['index.js']: (content) => {
        return content.includes('function A') && !content.includes('class A')
      },
    })
  })
})

describe('integration - tsconfig-override - customized', () => {
  const out = bunchee.once(__dirname, {
    args: ['--tsconfig', 'tsconfig.build.json'],
  })

  it('should use es8 output in build', async () => {
    expect(out).toHaveDistContent({
      ['index.js']: (content) => {
        return content.includes('class A') && !content.includes('function A')
      },
    })
  })
})
