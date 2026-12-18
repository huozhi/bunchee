import { describe, expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

describe('integration - ts-import-json-exports-condition', () => {
  const out = bunchee.once(__dirname)
  it('should output correct bundles and types import json with export condition', async () => {
    expect(out).toHaveDistContent({
      'index.js': '0.0.1',
      'index.d.ts': 'declare const version: string',
    })
  })
})
