import { describe, expect, it } from 'vitest'
import { createJob } from '../../testing-utils'

describe('integration ts-error', () => {
  const { job } = createJob({ directory: __dirname })

  // The project's own TypeScript emits the declarations. When its compiler
  // cannot run, the build fails with the compiler's output.
  it('should error when the TypeScript compiler fails', async () => {
    const { code, stderr } = job
    expect(code).toBe(1)
    expect(stderr).toMatch(/Failed to generate type declarations/)
    expect(stderr).toMatch(/Broken TypeScript compiler/)
  })
})
