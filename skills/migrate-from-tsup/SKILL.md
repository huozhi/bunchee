---
name: migrate-from-tsup
description: Migrate an npm package from tsup to bunchee, replacing tsup.config with package.json exports and checking that the published output stays compatible. Use when asked to move off tsup, replace tsup, or switch a tsup package to bunchee.
---

# Migrate from tsup to bunchee

bunchee has no config file. `exports` and `bin` in `package.json` say what to build, and source files are found by name. A migration moves what `tsup.config.*` says into `package.json`, file names and a few CLI flags, then deletes the config.

The published package must not change for its users: same export paths, same formats, same exported names, same dependencies left external. Compare against a build made with tsup before changing anything.

## 1. Record the current output

1. Read `tsup.config.*`, the `tsup` field in `package.json`, and every script that calls `tsup`. A config can export an array or a function: cover every variant.
2. Build with tsup and copy the output directory outside the project, for example to a temporary directory. bunchee cleans `dist`.
3. Check the options against [Stop and ask](#stop-and-ask) before editing.

In a monorepo, migrate one package at a time.

## 2. Declare the outputs in `exports`

Keep export paths and output files that `package.json` already declares. Users may depend on them. Only add what is missing.

tsup's file names, for reference when `exports` is missing:

| `type`     | `esm`            | `cjs`            |
| ---------- | ---------------- | ---------------- |
| `module`   | `.js`, `.d.ts`   | `.cjs`, `.d.cts` |
| `commonjs` | `.mjs`, `.d.mts` | `.js`, `.d.ts`   |

For `format: ['esm', 'cjs']` with `dts: true` in a `type: module` package:

```json
{
  "exports": {
    ".": {
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    }
  }
}
```

- `types` comes first and `default` last in each condition.
- For one format, use `{ "types": "...", "default": "..." }`.
- Without `dts` in tsup, leave out `types` and pass `--no-dts`.
- Adding `exports` to a package that had none blocks every path it does not list, `./package.json` included. List each path users could import before, or treat it as a breaking change and say so.
- An entry tsup built that no field in `package.json` points to is not built by bunchee. Ask whether it is used, then declare or drop it.

## 3. Match the source files

| Export or bin                       | Source                                    |
| ----------------------------------- | ----------------------------------------- |
| `"."`                               | `src/index.ts`                            |
| `"./utils"`                         | `src/utils.ts` or `src/utils/index.ts`    |
| `"./features/*"`                    | every module in `src/features/`           |
| `"bin": "./dist/cli.js"`            | `src/bin/index.ts`                        |
| `"bin": { "foo": "./dist/cli.js" }` | `src/bin/foo.ts`, named after the command |

Move or rename sources that do not match, with `git mv`, and fix relative imports in and to them. With a named `bin`, `src/bin/index.ts` is not found, even for a single command. Keep the `#!/usr/bin/env node` line in the bin source.

When moving a file would be disruptive, add a file at the expected path that re-exports it: `export * from './real-path'`, plus `export { default } from './real-path'` if it has a default export.

Files and directories starting with `_` in `src` are shared modules in bunchee, built as private chunks.

## 4. Translate the options

| tsup                                               | bunchee                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `entry`, `format`, `outDir`, `outExtension`, `dts` | `exports` and `bin`, as above                                                         |
| `clean: true`, `splitting`, `treeshake`, `shims`   | Default, remove                                                                       |
| `clean` not set                                    | `--no-clean` only if something else writes to `dist` before the build                 |
| `platform: 'node'` or not set                      | `--runtime node`: tsup defaults to node, bunchee to browser                           |
| `target`                                           | `compilerOptions.target` in tsconfig, which wins over `--target`                      |
| `minify: true`                                     | `--minify`. Source maps are then on by default: add `--no-sourcemap` if they were off |
| `sourcemap: true`                                  | `--sourcemap`                                                                         |
| `external: ['a', 'b']`                             | `--external=a,b`                                                                      |
| `noExternal: ['a']`                                | Move `a` to `devDependencies`: those are bundled when imported                        |
| `noExternal: [/.*/]`                               | `--no-external`                                                                       |
| `env: { API: 'x' }`                                | `API=x bunchee --env=API`                                                             |
| `define` of a `process.env.*`                      | Same as `env`                                                                         |
| `bundle: false`                                    | `--unbundle` (experimental)                                                           |
| `banner: { js: '"use client"' }`                   | Put `'use client'` at the top of the source files that need it. It is kept, per chunk |
| `banner: { js: '#!/usr/bin/env node' }`            | Put the line in the source under `src/bin/`                                           |
| `onSuccess: 'cmd'`                                 | `--success "cmd"`                                                                     |
| `onSuccess` function, `publicDir`                  | A script run after the build: `bunchee && node scripts/after-build.js`                |
| `loader: { '.txt': 'text' }`                       | Import with `?raw`: `import text from './a.txt?raw'`                                  |
| `tsconfig: 'x.json'`                               | `--tsconfig x.json`                                                                   |
| `watch`                                            | `--watch`                                                                             |

`dependencies` and `peerDependencies` are external in both. Pass packages that are only in `optionalDependencies` to `--external`, or they are bundled when installed.

tsup options that are missing here have no equivalent. Never drop one silently: report it, with what it did.

### Stop and ask

Ask before going on when the package relies on one of these. Staying on another bundler can be the right answer.

- `esbuildPlugins`, `plugins` or `esbuildOptions` that change the output: bunchee has no plugins.
- `format: 'iife'` or `globalName`, as for a script tag or CDN build.
- `define` or `inject` of anything other than environment variables.
- `loader` for other file types, such as `dataurl` or `file`.
- CSS modules, Sass or PostCSS.

## 5. Switch over

1. Replace `tsup` with `bunchee` in `devDependencies` using the project's package manager. Keep `typescript`.
2. Replace `tsup` in the scripts, and only pass the flags that are needed. The goal is `"build": "bunchee"`.
3. Delete `tsup.config.*` and the `tsup` field. Search the repository for what is left: CI, `turbo.json`, ESLint and tsconfig `include`s, contributing docs.

## 6. Verify

Build, and treat every warning as something to fix. "Missing source files" means step 3 is not done. Then compare with the output saved in step 1:

1. **Files**: each path in `exports`, `main`, `module`, `types` and `bin` exists. Names of shared chunks differ, which is fine.
2. **Exported names**: load each export path in every format it had, and compare `Object.keys` with the tsup build. Check `default` for CommonJS in particular.
3. **Externals**: compare the packages imported by the files. A file that grew a lot has a dependency bundled that was external before.
4. **Types**: compare the names exported by each declaration file, and run the project's type check.
5. **Directives**: `'use client'` and `'use server'` are at the top of the chunks that need them.
6. **Bin**: run each command.
7. Run `npx bunchee lint`, the project's tests, and `npm pack --dry-run` to see what gets published.

Finish with a short report: what changed in `package.json`, which files moved, how each tsup option was handled, and any difference in the output that users could notice.
