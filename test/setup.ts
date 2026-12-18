import { afterAll } from 'vitest'
import { removeFixtureCopies } from './testing-utils/fixture'

// Loaded through `setupFiles`, so this wraps every test file. Builds run in
// copies of their fixtures under test/.tmp (see testing-utils/fixture.ts),
// which are removed once the file is done; set TEST_NOT_CLEANUP to keep them.
afterAll(() => {
  removeFixtureCopies()
})
