import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration entry-index-index', () => {
  const out = bunchee.once(__dirname)
  it('should work with index file inside index directory', async () => {
    expect(out).toHaveDistContent({
      'default.js': /'index'/,
      'react-server.js': /\'react-server\'/,
    })

    const stdout = out.stdout
    expect(stdout).toContain('.                 dist/default.js')
    expect(stdout).toContain('. (react-server)  dist/react-server.js')
  })
})
