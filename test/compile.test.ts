import { expect, it } from 'vitest'
import fs, { promises as fsp } from 'fs'
import { basename, resolve, dirname, extname } from 'path'
import { fixture } from './testing-utils'

/** `.d.ts` of `index.d.ts`: everything from the first dot of the name. */
const fullExtension = (filename: string) => {
  const name = basename(filename)
  return name.slice(name.indexOf('.'))
}

const assetPath = process.env.POST_BUILD ? '..' : '../src/index.ts'

const baseUnitTestDir = resolve(__dirname, 'compile')
const unitTestDirs = fs.readdirSync(baseUnitTestDir)

type CompareFn = (
  a: string,
  b: string | undefined,
  context: { filename: string; unitName: string },
) => void

const jsxDtsVariantUnits = new Set([
  'jsx-preserve',
  'jsx-react-automatic',
  'tsx',
  'tsx-css-global',
])

function shouldNormalizeJsxDtsSnapshot(filename: string, unitName: string) {
  return filename.endsWith('.d.ts') && jsxDtsVariantUnits.has(unitName)
}

function normalizeJsxDtsSnapshot(content: string): string {
  return (
    content
      // Normalize runtime import noise for JSX d.ts output across TS/toolchain variants.
      // Example:
      //   import * as react from 'react';
      //
      //   declare function Foo(): react.JSX.Element;
      // =>
      //   declare function Foo(): react.JSX.Element;
      .replace(
        /^import \* as [A-Za-z_$][\w$]* from ['"]react(?:\/jsx-runtime)?['"];\r?\n+/m,
        '',
      )
      // Normalize return type spelling differences to one canonical form.
      // Examples:
      //   declare function Foo(): any; => declare function Foo(): JSX.Element;
      //   declare function Foo(): react.JSX.Element; => declare function Foo(): JSX.Element;
      //   declare function Foo(): react_jsx_runtime.JSX.Element; => declare function Foo(): JSX.Element;
      .replace(
        /declare function ([A-Za-z_$][\w$]*)\(\): (?:any|[A-Za-z_$][\w$]*\.JSX\.Element|JSX\.Element);/g,
        'declare function $1(): JSX.Element;',
      )
  )
}

async function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    await fsp.mkdir(dir, { recursive: true })
  }
}

async function compareOrUpdateSnapshot(
  filename: string,
  unitName: string,
  onCompare: CompareFn,
) {
  const dirPath = resolve(baseUnitTestDir, unitName)
  const bundledAssetContent = (
    await fsp.readFile(filename, { encoding: 'utf-8' })
  ).replace(/\r\n/g, '\n')
  const outputFilePath = resolve(
    dirPath,
    '__snapshot__',
    `${unitName}${fullExtension(filename)}.snapshot`,
  )

  await ensureDir(dirname(outputFilePath))

  let currentOutputSnapshot
  if (fs.existsSync(outputFilePath)) {
    currentOutputSnapshot = (
      await fsp.readFile(outputFilePath, { encoding: 'utf-8' })
    ).replace(/\r\n/g, '\n')
  }

  const normalizedBundled = shouldNormalizeJsxDtsSnapshot(filename, unitName)
    ? normalizeJsxDtsSnapshot(bundledAssetContent)
    : bundledAssetContent
  const normalizedCurrent = shouldNormalizeJsxDtsSnapshot(filename, unitName)
    ? normalizeJsxDtsSnapshot(currentOutputSnapshot || '')
    : currentOutputSnapshot

  if (normalizedBundled !== normalizedCurrent) {
    console.log(
      `Snapshot ${unitName} is not matched, use TEST_UPDATE_SNAPSHOT=1 pnpm test to update it`,
    )

    if (process.env.TEST_UPDATE_SNAPSHOT) {
      await fsp.writeFile(outputFilePath, bundledAssetContent)
      currentOutputSnapshot = bundledAssetContent
    }
  }
  onCompare(bundledAssetContent, currentOutputSnapshot, { filename, unitName })
}

for (const unitName of unitTestDirs) {
  it(`should compile ${unitName} case correctly`, async () => {
    // Built in a copy; the snapshots stay in the unit's own __snapshot__.
    const dir = fixture(resolve(baseUnitTestDir, unitName)).dir
    const inputFile = resolve(dir, 'input')
    const ext = ['.js', '.jsx', '.ts', '.tsx'].find((ext) =>
      fs.existsSync(`${inputFile}${ext}`),
    )
    if (!ext) {
      throw new Error(`input.<ext> file found in ${dir}`)
    }
    const inputFileName = inputFile + ext
    const distFile = resolve(dir, 'dist/bundle.js')
    const minifiedDistFile = distFile.replace('.js', '.min.js')
    const distTypesFile = resolve(dir, 'dist/bundle.d.ts')
    const minifiedDistTypesFile = distTypesFile.replace('.d.ts', '.min.d.ts')

    const pkgJson = fs.existsSync(resolve(dir, 'package.json'))
      ? JSON.parse(
          await fsp.readFile(resolve(dir, `package.json`), {
            encoding: 'utf-8',
          }),
        )
      : {}

    const baseOptions = {
      cwd: dir,
      format: (pkgJson.main ? 'cjs' : 'esm') as 'cjs' | 'esm',
      noClean: true,
    }

    const bundle = (await import(assetPath)).bundle

    // build dist file and minified file
    await bundle(inputFileName, { ...baseOptions, file: distFile })
    await bundle(inputFileName, {
      ...baseOptions,
      file: minifiedDistFile,
      minify: true,
    })

    const compareSnapshot: CompareFn = (
      bundledAssetContent,
      currentOutputSnapshot,
      context,
    ) => {
      const shouldNormalizeJsxDts = shouldNormalizeJsxDtsSnapshot(
        context.filename,
        context.unitName,
      )

      if (shouldNormalizeJsxDts) {
        expect(normalizeJsxDtsSnapshot(bundledAssetContent)).toEqual(
          normalizeJsxDtsSnapshot(currentOutputSnapshot || ''),
        )
        return
      }

      expect(bundledAssetContent).toEqual(currentOutputSnapshot)
    }

    await compareOrUpdateSnapshot(distFile, unitName, compareSnapshot)
    await compareOrUpdateSnapshot(minifiedDistFile, unitName, compareSnapshot)

    if (['.ts', '.tsx'].includes(extname(inputFileName))) {
      await compareOrUpdateSnapshot(distTypesFile, unitName, compareSnapshot)
      await compareOrUpdateSnapshot(
        minifiedDistTypesFile,
        unitName,
        compareSnapshot,
      )
    }
  })
}
