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

  it('should find a file, a directory index and their runtime variants', async () => {
    const sources = await list(
      'foo.ts',
      'foo.react-server.ts',
      'foo/index.tsx',
      'foo/index.browser.ts',
      'foo/other.ts',
      'foobar.ts',
      'nested/foo.ts',
    )
    expect(sources.find('./foo').sort()).toEqual([
      'foo.react-server.ts',
      'foo.ts',
      'foo/index.browser.ts',
      'foo/index.tsx',
    ])
    expect(sources.find('./foo.react-server')).toEqual(['foo.react-server.ts'])
    expect(sources.find('nested/foo')).toEqual(['nested/foo.ts'])
    expect(sources.find('nested')).toEqual([])
    expect(sources.find('./nested/foo/')).toEqual(['nested/foo.ts'])
  })

  it('should find the root index', async () => {
    const sources = await list('index.ts')
    expect(sources.find('./index')).toEqual(['index.ts'])
    expect(sources.find('./')).toEqual(['index.ts'])
  })

  it('should keep dots that are not a runtime in the name', async () => {
    const sources = await list('charts.min.js', 'v1.2/thing.ts')
    expect(sources.find('charts')).toEqual([])
    expect(sources.find('charts.min')).toEqual(['charts.min.js'])
    expect(sources.find('v1.2/thing')).toEqual(['v1.2/thing.ts'])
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
