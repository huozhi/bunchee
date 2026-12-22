import path from 'path'
import { pathToFileURL } from 'url'
import { expect, it } from 'vitest'
import { bunchee } from '../../testing-utils'

// The `development` output of one entry must not keep its default output from
// sharing modules with the other entries: state would exist twice.
it('should share one module between entries when one has a condition', async () => {
  const result = await bunchee.run(__dirname)
  expect(result).toSucceed()
  const load = (file: string) =>
    import(pathToFileURL(path.join(result.dist.dir, file)).href)
  const [index, client] = [await load('index.js'), await load('client.js')]
  expect(index.store).toBe(client.store)
})
