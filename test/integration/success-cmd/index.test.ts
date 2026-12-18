import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - success arg', () => {
  const out = bunchee.once(__dirname, {
    args: ['--success', 'node dist/index.js'],
  })

  it('should work', async () => {
    console.log(out.stdout + out.stderr)
    expect(out.code).toBe(0)
    expect(out.stdout).toContain('Log from --success')
  })
})
