import { existsSync } from 'fs'
import { isAbsolute } from 'path'
import type { Plugin } from 'rollup'

/**
 * In watch mode rollup keeps what the imports of an unchanged module resolved
 * to. When one of those files is renamed, say from `.js` to `.jsx`, it would
 * go on loading the old one, so the module is processed again instead.
 */
export function renamedImportsPlugin(): Plugin {
  return {
    name: 'renamed-imports',
    shouldTransformCachedModule({ resolvedSources }) {
      return Object.values(resolvedSources).some(
        ({ id, external }) =>
          !external && isAbsolute(id) && !existsSync(id.split('?')[0]),
      )
    },
  }
}
