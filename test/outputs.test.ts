import { execFile } from 'child_process'
import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { pathToFileURL } from 'url'
import { promisify } from 'util'
import { describe, expect, it } from 'vitest'
import { type Fixture, fixture, TMP_ROOT } from './testing-utils/fixture'

const run = promisify(execFile)
const FIXTURES = path.resolve(__dirname, 'integration')

/**
 * Whether what a build writes can be used, for every fixture whatever it was
 * made to test: declared files exist, load in Node.js in their own format, and
 * have declarations that TypeScript can follow.
 *
 * Packages that are not installed are fine, as the fixtures declare some that do
 * not exist. A file, or an export of one, that is not there is not.
 */

/** Fixtures that need arguments to build. */
const ARGS: Record<string, string[]> = {
  'many-entries-cli': ['./src/custom-entry.ts'],
}

/** Fixtures of builds that fail. */
const FAILING = new Set([
  'conflicted-entry',
  'errors/compile-error',
  'ts-error',
])

/** Fixtures that are wrong on purpose, and what is wrong with them. */
const EXPECTED: Record<string, string[]> = {
  // `main` and `require` point at an `.mjs` file.
  'lint/cjs-pkg-esm-main-field': [
    'require index.mjs: ReferenceError: exports is not defined in ES module scope',
  ],
  'lint/invalid-exports-cjs': [
    'require index.mjs: ReferenceError: exports is not defined in ES module scope',
  ],
  // Without the sources of some exports.
  'lint/condition-order': [
    './dist/index.d.ts does not exist',
    './dist/nested.js does not exist',
    './dist/nested.d.ts does not exist',
  ],
  'missing-entry-file': [
    './dist/foo.js does not exist',
    './dist/bar.js does not exist',
  ],
}

/** Its `types` conditions point at JavaScript. */
const INVALID_TYPES = 'js-bad-configured-types'

function listFixtures(dir = FIXTURES): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  if (entries.some((entry) => entry.name === 'package.json')) return [dir]
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .flatMap((entry) => listFixtures(path.join(dir, entry.name)))
}

/** Loads files one by one, and prints what is wrong with them. */
const LOADER = `
  import { createRequire } from 'module'
  const require = createRequire(import.meta.url)
  for (const [mode, file] of JSON.parse(process.argv[1])) {
    try {
      if (mode === 'require') require(file)
      else await import(file)
    } catch (error) {
      console.log('\\n@@' + JSON.stringify([mode, file, String(error.code), String(error)]))
    }
  }
  process.exit(0)
`

type Target = { file: string; conditions: string[] }

/** The files package.json points to, read without bunchee's own code. */
function listTargets(value: unknown, conditions: string[] = []): Target[] {
  if (typeof value === 'string') return [{ file: value, conditions }]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) =>
    listTargets(child, [...conditions, key]),
  )
}

async function findProblems(fx: Fixture): Promise<string[]> {
  const { exports, main, module, types, bin } = JSON.parse(
    fx.read('package.json'),
  )
  const targets = [
    ...listTargets(exports),
    ...listTargets({ require: main, import: module, types }),
  ].filter(({ file }) => !file.includes('*'))
  const declared = [...targets, ...listTargets(bin)].map(({ file }) => file)
  const problems = [...new Set(declared)]
    .filter((file) => !fx.exists(file))
    .map((file) => `${file} does not exist`)

  const loads = targets
    .filter(({ file }) => /\.[cm]?js$/.test(file) && fx.exists(file))
    .map(({ file, conditions }) => {
      const absolute = path.join(fx.dir, file)
      return conditions.includes('require')
        ? ['require', absolute]
        : ['import', pathToFileURL(absolute).href]
    })
  const { stdout } = await run(
    process.execPath,
    ['--input-type=module', '-e', LOADER, JSON.stringify(loads)],
    { cwd: fx.dir },
  )
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('@@')) continue
    const [mode, file, code, message] = JSON.parse(line.slice(2))
    // The addons of the fixtures are empty files, which are found but not loaded.
    if (code === 'ERR_DLOPEN_FAILED') continue
    const isMissingPackage =
      /_NOT_FOUND$/.test(code) &&
      /Cannot find (package|module) '[^./]/.test(message)
    if (!isMissingPackage) {
      problems.push(`${mode} ${path.basename(file)}: ${message.split('\n')[0]}`)
    }
  }
  return problems
}

describe('outputs of every fixture', () => {
  const declarations: string[] = []

  it.concurrent.each(
    listFixtures().map((dir) =>
      path.relative(FIXTURES, dir).split(path.sep).join('/'),
    ),
  )('%s', async (name) => {
    const fx = fixture(path.join(FIXTURES, name))
    const { code } = await fx.build({ args: ARGS[name] })
    expect(code !== 0).toBe(FAILING.has(name))
    if (code !== 0) return
    if (name !== INVALID_TYPES) {
      declarations.push(
        ...fx
          .files()
          .filter((file) => /\.d\.[cm]?ts$/.test(file))
          .map((file) => path.join(fx.distDir, file)),
      )
    }
    expect(await findProblems(fx)).toEqual(EXPECTED[name] ?? [])
  })

  // Together, as starting the compiler takes longer than checking them.
  it('have valid declarations', async () => {
    const typescript = createRequire(import.meta.url).resolve(
      'typescript/package.json',
    )
    const config = path.join(TMP_ROOT, 'tsconfig.outputs.json')
    fs.writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          strict: true,
          target: 'esnext',
          module: 'nodenext',
          jsx: 'react-jsx',
          types: [],
        },
        files: declarations,
      }),
    )
    const { stdout } = await run(
      process.execPath,
      [
        path.join(path.dirname(typescript), 'bin/tsc'),
        '-p',
        config,
        '--pretty',
        'false',
      ],
      { maxBuffer: 64 * 1024 * 1024 },
    ).catch((error) => error)
    const errors = stdout
      .split(/\r?\n/)
      .filter((line: string) => line.includes('error TS'))
    expect(errors).toEqual([])
  })
})
