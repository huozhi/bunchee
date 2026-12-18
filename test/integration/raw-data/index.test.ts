import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - raw-data', () => {
  const out = bunchee.once(__dirname)

  it('should generate proper assets', async () => {
    const contents = out.dist.contents()
    expect(contents['index.js']).toMatchInlineSnapshot(`
      "const data$2 = "thisismydata";

      const data$1 = "# Test File\\n\\nThis is a test markdown file for the \`?raw\` query parameter feature. ";

      const data = data$2;
      const rawMarkdown = data$1;

      export { data, rawMarkdown };
      "
    `)
  })
})
