import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration dotted-subpaths', () => {
  const out = bunchee.once(__dirname)

  it('should build subpaths that contain a literal dot', async () => {
    // Regression: `./v1.2/thing` and `./charts.min` were truncated to `./v1`
    // and `./charts`, so neither entry resolved to a source file.
    expect(out).toHaveDistFiles(['index.js', 'v1.2/thing.js', 'charts.min.js'])

    const contents = out.dist.contents()
    expect(contents['v1.2/thing.js']).toContain('thing')
    expect(contents['charts.min.js']).toContain('charts')
  })
})
