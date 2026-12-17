import { describe, it } from 'vitest'
import { assertFilesContent, createJob } from '../../testing-utils'

// Under `moduleResolution: "nodenext"` TypeScript does not resolve the
// extensionless import, so the compilation never reaches `utils/answer.ts`
// from the entry. The bundler does, and its declaration is emitted on demand.
describe('integration - ts-nodenext-extensionless', () => {
  const { distDir } = createJob({ directory: __dirname })

  it('should emit declarations for modules TypeScript could not resolve', async () => {
    await assertFilesContent(distDir, {
      'index.d.ts': 'declare const answer = 42;',
    })
  })
})
