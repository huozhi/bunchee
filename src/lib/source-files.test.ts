import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { isPrivateSource, isTestSource, listSourceFiles } from './source-files'

describe('listSourceFiles', () => {
  let directory: string

  async function list(...files: string[]) {
    directory = mkdtempSync(path.join(tmpdir(), 'bunchee-sources-'))
    for (const file of files) {
      const absolute = path.join(directory, file)
      mkdirSync(path.dirname(absolute), { recursive: true })
      writeFileSync(absolute, '')
    }
    return listSourceFiles(directory)
  }

  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  it('should find a file, or the index of a directory', async () => {
    const sources = await list('foo.ts', 'foobar.ts', 'nested/index.tsx')
    expect(sources.find('./foo')).toBe('foo.ts')
    expect(sources.find('./nested')).toBe('nested/index.tsx')
    expect(sources.find('./nested/')).toBe('nested/index.tsx')
    expect(sources.find('./nested/index')).toBe('nested/index.tsx')
    expect(sources.find('./nested/foo')).toBeUndefined()
  })

  it('should find the source of a condition', async () => {
    const sources = await list(
      'foo.react-server.ts',
      'nested/index.browser.ts',
      'index.development.ts',
    )
    expect(sources.find('./foo')).toBeUndefined()
    expect(sources.find('./foo.react-server')).toBe('foo.react-server.ts')
    expect(sources.find('./nested.browser')).toBe('nested/index.browser.ts')
    expect(sources.find('./index.development')).toBe('index.development.ts')
  })

  it('should find the root index', async () => {
    const sources = await list('index.ts')
    expect(sources.find('./index')).toBe('index.ts')
    expect(sources.find('./')).toBe('index.ts')
  })

  it('should keep dots that are not a condition in the name', async () => {
    const sources = await list('charts.min.js', 'v1.2/thing.ts')
    expect(sources.find('charts')).toBeUndefined()
    expect(sources.find('charts.min')).toBe('charts.min.js')
    expect(sources.find('v1.2/thing')).toBe('v1.2/thing.ts')
  })

  it('should throw if there are several sources', async () => {
    const sources = await list('foo.ts', 'foo/index.jsx', 'bar.ts')
    expect(sources.find('./bar')).toBe('bar.ts')
    expect(() => sources.find('./foo')).toThrow(
      'Conflicted entry files found for entries: ./foo.ts, ./foo/index.jsx',
    )
  })

  it('should leave out hidden files and files that are not modules', async () => {
    const sources = await list('a.ts', 'a.css', '.hidden/b.ts', '.c.ts')
    expect(sources.files).toEqual(['a.ts'])
  })
})

it('should tell private and test sources', () => {
  expect(
    ['_a.ts', 'b/_a.ts', '_b/a.ts', '_b/c/a.ts', 'a_b.ts'].filter(
      isPrivateSource,
    ),
  ).toEqual(['_a.ts', 'b/_a.ts', '_b/a.ts'])
  expect(
    ['a.test.ts', '__tests__/a.ts', 'b/__mocks__/c/a.ts', 'test.ts'].filter(
      isTestSource,
    ),
  ).toEqual(['a.test.ts', '__tests__/a.ts', 'b/__mocks__/c/a.ts'])
})
