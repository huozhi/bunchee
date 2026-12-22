import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - shared-module-with-suffix', () => {
  const out = bunchee.once(__dirname)
  it('should alias correctly for the shared module with special suffix', async () => {
    expect(out).toHaveDistContent({
      'client.mjs': `./_private/util.browser.mjs`,
    })
  })
})
