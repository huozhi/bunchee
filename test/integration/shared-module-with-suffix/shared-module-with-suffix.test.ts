import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

// TODO: this is not available as browser cannot be the fallback condition
// Until later we can use chunk split to create shared entry then it will be easier.
describe.skip('integration - shared-module-with-suffix', () => {
  const out = bunchee.once(__dirname)
  it('should alias correctly for the shared module with special suffix', async () => {
    expect(out).toHaveDistContent({
      'client.mjs': `./_private/util.browser.mjs`,
    })
  })
})
