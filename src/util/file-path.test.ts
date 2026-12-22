import { describe, expect, it } from 'vitest'
import { baseNameWithoutExtension } from './file-path'

describe('baseNameWithoutExtension', () => {
  it('should return full base name without last extension of file path', () => {
    // give few segments nested file path
    expect(baseNameWithoutExtension('dist/foo/nested/index.js')).toBe('index')
    expect(
      baseNameWithoutExtension('dist/foo/nested/index.development.ts'),
    ).toBe('index.development')
    expect(
      baseNameWithoutExtension('dist/foo/nested/index.react-server.js'),
    ).toBe('index.react-server')
  })
})
