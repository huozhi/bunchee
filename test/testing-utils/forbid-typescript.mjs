// Loaded into a bunchee process with `--import`. A build that needs no
// TypeScript must neither load the compiler nor start `tsc`: either makes it
// fail here, loudly, instead of passing unnoticed.
import childProcess from 'node:child_process'
import { registerHooks, syncBuiltinESMExports } from 'node:module'

const TYPESCRIPT = /[\\/]node_modules[\\/](typescript|@typescript)[\\/]/

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context)
    if (TYPESCRIPT.test(decodeURIComponent(resolved.url))) {
      throw new Error(`TypeScript must not be loaded: ${resolved.url}`)
    }
    return resolved
  },
})

for (const name of ['execFile', 'spawn', 'fork']) {
  const original = childProcess[name]
  childProcess[name] = function (file, args, ...rest) {
    const command = [file, ...(Array.isArray(args) ? args : [])].map(String)
    if (command.some((part) => TYPESCRIPT.test(part))) {
      throw new Error(`TypeScript must not be run: ${command.join(' ')}`)
    }
    return original.call(this, file, args, ...rest)
  }
}
syncBuiltinESMExports()
