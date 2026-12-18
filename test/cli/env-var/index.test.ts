import { expect, test } from 'vitest'
import { bunchee } from '../../testing-utils'

test(`cli env-var should work properly`, async () => {
  const out = await bunchee.run(__dirname, {
    args: ['index.js', '--env', 'MY_TEST_ENV', '-o', 'dist/index.js'],
    env: { MY_TEST_ENV: 'my-test-value' },
  })
  expect(out).toSucceed()
  expect(out).toHaveDistContent({ 'index.js': 'my-test-value' })
})
