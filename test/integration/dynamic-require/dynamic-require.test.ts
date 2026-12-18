import { describe, expect, it } from 'vitest'
import fs from 'fs'
import { bunchee } from '../../testing-utils'

describe('integration - dynamic-require', () => {
  const out = bunchee.once(__dirname)

  it('should work to include the relative dynamic module', async () => {
    expect(out.dist.files()).toEqual([
      'foo.cjs',
      'foo.js',
      'index.cjs',
      'index.js',
    ])
    // TODO: add helper of read content of dist file

    // For require calls to the relative path, the value should be bundled
    expect(fs.readFileSync(`${out.dist.dir}/index.cjs`, 'utf-8')).toContain(
      `return 'being-required'`,
    )
    expect(fs.readFileSync(`${out.dist.dir}/index.js`, 'utf-8')).toContain(
      `return 'being-required'`,
    )
    // For require calls to the external library, the value should not be bundled
    expect(fs.readFileSync(`${out.dist.dir}/foo.cjs`, 'utf-8')).not.toContain(
      `external-lib-value`,
    )
    expect(fs.readFileSync(`${out.dist.dir}/foo.js`, 'utf-8')).not.toContain(
      `external-lib-value`,
    )
  })
})
