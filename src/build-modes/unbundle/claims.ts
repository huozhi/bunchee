import { existsSync } from 'fs'
import { isAbsolute } from 'path'
import { assertPublishable, unbundleError } from './paths'

type Claim = { module: string; format: string | undefined }

/** The files one rollup output writes. */
export type OutputClaims = {
  /** Forgets the files of the previous build, in watch mode. */
  reset(): void
  claim(file: string, module: string, dir: string): void
}

/**
 * Which module writes which file, across every output of a build. Two modules
 * that end up at the same path are an error, rather than one overwriting the
 * other or rollup numbering the second.
 */
export function createClaimRegistry({ watch = false } = {}) {
  const outputs = new Set<Map<string, Claim>>()

  return {
    /** `format` is left out for files that are the same in every format. */
    forOutput(format?: string): OutputClaims {
      const own = new Map<string, Claim>()
      outputs.add(own)
      return {
        reset: () => own.clear(),
        claim(file, module, dir) {
          assertPublishable(file, dir)
          for (const claims of outputs) {
            const previous = claims.get(file)
            if (!previous) continue
            if (previous.module !== module) {
              // Graphs rebuild separately in watch mode: another one may not
              // have caught up yet with a source that was renamed.
              if (watch && claims !== own && isGone(previous.module)) continue
              throw unbundleError(
                'BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT',
                `Unbundle modules "${previous.module}" and "${module}" both write "${file}". Rename a source file or change an exports output path.`,
              )
            }
            if (previous.format !== format) {
              throw unbundleError(
                'BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT',
                `Unbundle module "${module}" is written to "${file}" as both ${previous.format} and ${format}. Give the two formats different extensions (.mjs, .cjs) or directories in package.json exports.`,
              )
            }
          }
          own.set(file, { module, format })
        },
      }
    },
  }
}

const isGone = (module: string) =>
  isAbsolute(module) && !existsSync(module.split('?')[0])
