import { createOutputCleaner } from '../lib/output-cleaner'
import { bundledMode } from '../build-modes/bundled'
import { expect, test } from 'vitest'
import { resolve } from 'path'
import type { BuildContext } from '../types'
import { createOutputState } from '../plugins/output-state-plugin'
import { buildInputConfig } from './input'

test('JS graphs leave declaration plugin initialization to the DTS graph', async () => {
  const entry = {
    name: '.',
    source: resolve('src/index.ts'),
    targets: [{ path: './dist/index.js', conditions: ['import'] }],
  }
  const entries = { '.': entry }
  const context: BuildContext = {
    mode: bundledMode,
    cleanOutputDir: createOutputCleaner(process.cwd()),
    cwd: process.cwd(),
    pkg: { name: 'test', type: 'module' },
    entries,
    useTypeScript: true,
    tsOptions: { tsConfigPath: undefined, tsCompilerOptions: {} },
    browserslistConfig: undefined,
    pluginContext: {
      outputState: createOutputState({ entries }),
      undeclaredImports: new Set(),
    },
  }

  const inputs = { index: entry.source }
  const output = {
    name: '.',
    source: entry.source,
    file: resolve('dist/index.js'),
    format: 'esm' as const,
    target: entry.targets[0],
  }
  await buildInputConfig({ dts: false }, output, context, false, inputs)
  expect(context.pluginContext.dtsPlugin).toBeUndefined()

  const config = await buildInputConfig({}, output, context, true, inputs)
  expect(context.pluginContext.dtsPlugin).toBeDefined()
  expect(config.plugins).toContain(context.pluginContext.dtsPlugin)
})
