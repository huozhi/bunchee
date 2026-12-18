import fs from 'fs'
import { TMP_ROOT } from './testing-utils/fixture'

// Fixture copies are removed after each test file (see setup.ts). A file that
// is skipped as a whole runs no hooks, so whatever it copied while it was
// collected is removed here, after the run, together with anything an
// interrupted run left.
export function teardown() {
  if (!process.env.TEST_NOT_CLEANUP) {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true })
  }
}
