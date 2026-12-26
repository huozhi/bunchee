import type { Plugin } from 'rollup'
import { resolve } from 'path'
import type { OutputClaims } from './claims'
import { unbundleError } from './paths'

/** Turns the conflicts rollup only logs into errors. */
export function unbundleConflictErrors(): Plugin {
  return {
    name: 'unbundle-conflict-errors',
    onLog(_level, log) {
      if (log.code === 'FILE_NAME_CONFLICT')
        throw unbundleError(
          'BUNCHEE_UNBUNDLE_OUTPUT_CONFLICT',
          `${log.message} Rename the conflicting asset or exports path.`,
        )
    },
  }
}

/**
 * An output plugin, as each output has claims of its own. Chunks are claimed
 * while they are named (createUnbundleFileNames), before Rollup could
 * deconflict them with a numeric suffix. Assets are named by the plugins that
 * emit them, so they are claimed once the bundle is complete.
 */
export function unbundleOutputGuard(
  chunks: OutputClaims,
  assets: OutputClaims,
): Plugin {
  return {
    name: 'unbundle-output-paths',
    // Comes before any chunk of the output is named, in every rebuild.
    renderStart() {
      chunks.reset()
      assets.reset()
    },
    generateBundle: {
      order: 'post',
      handler(options, bundle) {
        const dir = options.dir!
        for (const file of Object.values(bundle)) {
          if (file.type !== 'asset') continue
          const owners = file.originalFileNames.length
            ? file.originalFileNames
            : [`asset:${file.fileName}`]
          for (const owner of owners)
            assets.claim(resolve(dir, file.fileName), owner, dir)
        }
      },
    },
  }
}
