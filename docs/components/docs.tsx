import React, { useEffect, useRef, useState } from 'react'
import { BlockSpacer, CodeBlock, MarkdownTitle, Table } from './ui'

type Section = { id: string; title: string; body: React.ReactNode }
type Group = { id: string; title: string; sections: Section[] }

const groups: Group[] = [
  {
    id: 'start',
    title: 'Getting started',
    sections: [
      {
        id: 'install',
        title: 'Install',
        body: (
          <>
            <p>Needs Node.js 22.12+. TypeScript 5, 6 and 7 are supported.</p>
            <CodeBlock>{`npm install --save-dev bunchee typescript`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'prepare',
        title: 'Set up a package',
        body: (
          <>
            <p>
              <code>prepare</code> fills in <code>package.json</code> from the
              files in <code>src/</code>.
            </p>
            <CodeBlock>{`npx bunchee prepare         # ESM only
npx bunchee prepare --cjs   # ESM and CommonJS
npm run build`}</CodeBlock>
            <p>The result for a TypeScript package:</p>
            <CodeBlock>{`{
  "type": "module",
  "files": ["dist"],
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "bunchee",
    "prepublishOnly": "npm run build"
  }
}`}</CodeBlock>
          </>
        ),
      },
    ],
  },
  {
    id: 'package',
    title: 'Package exports',
    sections: [
      {
        id: 'entries',
        title: 'Entry files',
        body: (
          <>
            <p>
              Each export name maps to a file in <code>src/</code>.
            </p>
            <Table
              head={['Source file', 'Export name', 'Output']}
              rows={[
                [
                  <code>src/index.ts</code>,
                  <code>"."</code>,
                  <code>./dist/index.js</code>,
                ],
                [
                  <code>src/lite.ts</code>,
                  <code>"./lite"</code>,
                  <code>./dist/lite.js</code>,
                ],
                [
                  <code>src/react/index.ts</code>,
                  <code>"./react"</code>,
                  <code>./dist/react.js</code>,
                ],
              ]}
            />
            <CodeBlock>{`{
  "exports": {
    ".": "./dist/index.js",
    "./lite": "./dist/lite.js",
    "./react": "./dist/react.js"
  }
}`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'formats',
        title: 'Output formats',
        body: (
          <>
            <Table
              head={['Extension', 'Format']}
              rows={[
                [<code>.mjs</code>, 'ES module'],
                [<code>.cjs</code>, 'CommonJS'],
                [
                  <code>.js</code>,
                  <>
                    Follows <code>type</code> in <code>package.json</code>
                  </>,
                ],
              ]}
            />
            <p>To publish both formats:</p>
            <CodeBlock>{`{
  "type": "module",
  "exports": {
    "import": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "require": {
      "types": "./dist/index.d.cts",
      "default": "./dist/index.cjs"
    }
  }
}`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'typescript',
        title: 'TypeScript declarations',
        body: (
          <>
            <p>
              Add a <code>types</code> condition, and put it first.
            </p>
            <CodeBlock>{`{
  "exports": {
    "types": "./dist/index.d.ts",
    "default": "./dist/index.js"
  }
}`}</CodeBlock>
            <p>
              Type errors do not fail the build; check them with{' '}
              <code>tsc --noEmit</code>.
            </p>
            <Table
              head={['To', 'Use']}
              rows={[
                [
                  'Emit declaration maps',
                  <>
                    <code>declarationMap</code> in <code>tsconfig.json</code>
                  </>,
                ],
                [
                  'Use the automatic JSX runtime',
                  <>
                    <code>"jsx": "react-jsx"</code> in{' '}
                    <code>tsconfig.json</code>
                  </>,
                ],
                [
                  'Inline types from bundled packages',
                  <code>--dts-bundle</code>,
                ],
                ['Skip declarations', <code>--no-dts</code>],
              ]}
            />
          </>
        ),
      },
      {
        id: 'wildcards',
        title: 'Wildcard exports',
        body: (
          <>
            <p>
              A <code>*</code> matches files in <code>src/</code>, including
              nested ones. Tests and <code>_private</code> files are skipped.
            </p>
            <CodeBlock>{`{
  "exports": {
    "./features/*": "./dist/features/*.js"
  }
}

src/features/auth.ts       ->  ./features/auth
src/features/user/index.ts ->  ./features/user
src/features/admin/log.ts  ->  ./features/admin/log`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'conditions',
        title: 'Runtime conditions',
        body: (
          <>
            <p>
              Add a source file with the condition as its suffix. Without one,
              the default source is used.
            </p>
            <CodeBlock>{`src/index.ts
src/index.react-server.ts

{
  "exports": {
    "react-server": "./dist/index.react-server.js",
    "default": "./dist/index.js"
  }
}`}</CodeBlock>
            <p>
              Supported: <code>react-server</code>, <code>react-native</code>,{' '}
              <code>edge-light</code>, <code>browser</code>, <code>node</code>,{' '}
              <code>workerd</code>, <code>deno</code>, <code>bun</code>,{' '}
              <code>electron</code>.
            </p>
          </>
        ),
      },
      {
        id: 'dev-prod',
        title: 'Development and production',
        body: (
          <>
            <p>
              Each build gets its own <code>process.env.NODE_ENV</code>.
            </p>
            <CodeBlock>{`{
  "exports": {
    "development": "./dist/index.development.js",
    "production": "./dist/index.production.js",
    "default": "./dist/index.js"
  }
}`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'binaries',
        title: 'Command-line binaries',
        body: (
          <>
            <p>
              Files in <code>src/bin/</code> match the <code>bin</code> field.
              The shebang line is added for you.
            </p>
            <CodeBlock>{`// src/bin/index.ts
{ "bin": "./dist/bin.js" }

// src/bin/foo.ts and src/bin/bar.ts
{
  "bin": {
    "foo": "./dist/bin/foo.js",
    "bar": "./dist/bin/bar.js"
  }
}`}</CodeBlock>
          </>
        ),
      },
    ],
  },
  {
    id: 'source',
    title: 'Source code',
    sections: [
      {
        id: 'dependencies',
        title: 'Dependencies',
        body: (
          <>
            <Table
              head={['Where it is listed', 'In the output']}
              rows={[
                [<code>dependencies</code>, 'Kept as an import'],
                [<code>peerDependencies</code>, 'Kept as an import'],
                [<code>devDependencies</code>, 'Bundled when imported'],
              ]}
            />
            <CodeBlock>{`bunchee --external=dep1,dep2   # keep more packages as imports
bunchee --no-external          # bundle every dependency`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'shared-modules',
        title: 'Shared modules',
        body: (
          <>
            <p>
              Prefix a file or directory with <code>_</code> to share one
              instance of it across entries, without exporting it.
            </p>
            <CodeBlock>{`// src/_context.ts
export const AppContext = createContext(null)

// src/index.ts and src/index.react-server.ts
import { AppContext } from './_context'`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'directives',
        title: 'Server Components',
        body: (
          <>
            <p>
              Modules with <code>"use client"</code>, <code>"use server"</code>{' '}
              or <code>"use cache"</code> get their own chunks and keep the
              directive.
            </p>
            <CodeBlock>{`src/index.ts    ->  dist/index.js
src/button.ts   ->  dist/button-<hash>.js   // 'use client'
src/action.ts   ->  dist/action-<hash>.js   // 'use server'`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'path-alias',
        title: 'Path aliases',
        body: (
          <>
            <CodeBlock>{`// package.json
{ "imports": { "#util": "./src/util.ts" } }

// tsconfig.json
{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }

// src/index.ts
import { format } from '#util'
import { theme } from '@/theme'`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'css',
        title: 'CSS',
        body: (
          <>
            <p>
              CSS is bundled into the JavaScript and applied when it loads in a
              browser. It works without inline <code>{'<style>'}</code> tags,
              unless the CSS uses <code>@import</code>.
            </p>
            <CodeBlock>{`import './style.css'

export const Foo = () => <div className="foo">foo</div>`}</CodeBlock>
            <p>
              To publish a stylesheet that users import themselves, add it to{' '}
              <code>exports</code>. It is built from the file of the same name
              in <code>src</code>, with local <code>@import</code>s inlined.
            </p>
            <CodeBlock>{`{
  "exports": {
    ".": "./dist/index.js",
    "./style.css": "./dist/style.css"
  },
  "sideEffects": ["**/*.css"]
}`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'assets',
        title: 'Other file types',
        body: (
          <>
            <Table
              head={['Import', 'Result']}
              rows={[
                [
                  <>
                    <code>.txt</code>, <code>.data</code>
                  </>,
                  'File content as a string',
                ],
                [
                  <>
                    Any file with <code>?raw</code>
                  </>,
                  'File content as a string',
                ],
                [<code>.json</code>, 'Parsed value'],
                [
                  <code>.wasm</code>,
                  <>
                    A function that returns a promise for the compiled module,
                    or the instance if you pass imports
                  </>,
                ],
                [
                  <code>.node</code>,
                  'The addon; its binary is copied next to the output',
                ],
              ]}
            />
            <CodeBlock>{`import text from './data.txt'
import readme from './README.md?raw'
import config from './config.json'
import loadWasm from './math.wasm'
import addon from './addon.node'`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'env',
        title: 'Environment variables',
        body: (
          <>
            <p>
              Inline variables at build time. The rest stay as{' '}
              <code>process.env.NAME</code>.
            </p>
            <CodeBlock>{`API_URL=https://example.com bunchee --env=API_URL,NODE_ENV`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'targets',
        title: 'Syntax target',
        body: (
          <>
            <p>The first one that is set wins:</p>
            <ol>
              <li>
                <code>target</code> in <code>tsconfig.json</code>
              </li>
              <li>
                <code>browserslist</code> in <code>package.json</code>, for the{' '}
                <code>browser</code> runtime
              </li>
              <li>
                <code>--target</code>, <code>es2022</code> by default
              </li>
            </ol>
          </>
        ),
      },
    ],
  },
  {
    id: 'build',
    title: 'Build and publish',
    sections: [
      {
        id: 'watch',
        title: 'Watch mode',
        body: (
          <>
            <CodeBlock>{`bunchee --watch                           # rebuild on changes
bunchee --success "node ./dist/index.js"  # run after a build
bunchee --watch --success "node ./dist/index.js"`}</CodeBlock>
            <p>
              In watch mode, the command restarts after each successful rebuild.
            </p>
          </>
        ),
      },
      {
        id: 'minify',
        title: 'Minify and source maps',
        body: (
          <>
            <CodeBlock>{`bunchee --sourcemap
bunchee --minify                  # includes source maps
bunchee --minify --no-sourcemap`}</CodeBlock>
          </>
        ),
      },
      {
        id: 'unbundle',
        title: 'Unbundle',
        body: (
          <>
            <p>
              Writes one file per source module instead of one bundle per entry.
            </p>
            <CodeBlock>{`bunchee --unbundle

src/index.ts         ->  dist/index.js         dist/index.cjs
src/utils/format.ts  ->  dist/utils/format.js  dist/utils/format.cjs`}</CodeBlock>
            <ul>
              <li>
                Needs <code>exports</code> or <code>bin</code>, which define the
                output paths, so <code>--output</code> does not apply.
              </li>
              <li>
                Bundled dependencies and workspace packages go to{' '}
                <code>_vendor/</code>, and files of the package outside{' '}
                <code>src</code> to <code>_root/</code>.
              </li>
              <li>
                ESM and CommonJS outputs need different extensions or
                directories.
              </li>
              <li>
                Set <code>sideEffects</code> in <code>package.json</code> to
                help consumers tree-shake.
              </li>
            </ul>
          </>
        ),
      },
      {
        id: 'lint',
        title: 'Check before publishing',
        body: (
          <>
            <p>
              Run it after a build. It exits with code 1 if it finds a problem.
            </p>
            <CodeBlock>{`npx bunchee lint`}</CodeBlock>
            <Table
              head={['Checks', 'Problem']}
              rows={[
                [
                  <code>files</code>,
                  'Exported files are not published or do not exist',
                ],
                [
                  'Extensions',
                  <>
                    File format does not match <code>import</code> or{' '}
                    <code>require</code>
                  </>,
                ],
                [
                  'Condition order',
                  <>
                    <code>types</code> is not first, or <code>default</code> is
                    not last
                  </>,
                ],
                [
                  'Dependencies',
                  <>
                    <code>workspace:</code> ranges would be published as-is
                  </>,
                ],
              ]}
            />
          </>
        ),
      },
    ],
  },
  {
    id: 'reference',
    title: 'Reference',
    sections: [
      {
        id: 'cli',
        title: 'CLI',
        body: (
          <>
            <CodeBlock>{`bunchee [entry] [options]
bunchee prepare [--cjs]
bunchee lint`}</CodeBlock>
            <p>
              With no entry, everything in <code>package.json</code> is built.
              To build one file:
            </p>
            <CodeBlock>{`bunchee ./src/foo.ts -f esm -o ./dist/foo.js`}</CodeBlock>
            <Table
              head={['Option', 'Description']}
              rows={[
                [
                  <code>-o, --output {'<file>'}</code>,
                  'Output file for a single entry',
                ],
                [
                  <code>-f, --format {'<format>'}</code>,
                  <>
                    Format used with <code>--output</code>: <code>esm</code>{' '}
                    (default), <code>cjs</code>, <code>iife</code>,{' '}
                    <code>umd</code>, <code>amd</code> or <code>system</code>
                  </>,
                ],
                [<code>-w, --watch</code>, 'Rebuild on changes'],
                [
                  <code>-m, --minify</code>,
                  'Minify the output and emit source maps',
                ],
                [<code>--sourcemap</code>, 'Emit source maps'],
                [
                  <code>--target {'<target>'}</code>,
                  <>
                    Syntax target, <code>es2022</code> by default
                  </>,
                ],
                [
                  <code>--runtime {'<runtime>'}</code>,
                  <>
                    <code>browser</code> (default) or <code>node</code>
                  </>,
                ],
                [
                  <code>--env {'<names>'}</code>,
                  'Variables to inline, separated by commas',
                ],
                [
                  <code>--external {'<names>'}</code>,
                  'Packages to keep as imports, separated by commas',
                ],
                [<code>--no-external</code>, 'Bundle every dependency'],
                [<code>--no-dts</code>, 'Skip declaration files'],
                [
                  <code>--dts-bundle</code>,
                  'Inline types from packages that are not external',
                ],
                [
                  <code>--tsconfig {'<file>'}</code>,
                  'Path to the tsconfig file',
                ],
                [
                  <code>--no-clean</code>,
                  'Keep existing files in the output directory',
                ],
                [<code>--unbundle</code>, 'Emit one file per source module'],
                [
                  <code>--success {'<cmd>'}</code>,
                  'Command to run after a successful build',
                ],
                [<code>--cwd {'<dir>'}</code>, 'Project directory'],
                [<code>-v, --version</code>, 'Print the version'],
                [<code>-h, --help</code>, 'Print help'],
              ]}
            />
          </>
        ),
      },
      {
        id: 'api',
        title: 'Node.js API',
        body: (
          <>
            <p>
              ESM only. Pass an empty entry to build from{' '}
              <code>package.json</code>.
            </p>
            <CodeBlock>{`import { bundle, type BundleConfig } from 'bunchee'

const options: BundleConfig = {
  cwd: process.cwd(),
  clean: true,
  runtime: 'node',
  minify: true,
  sourcemap: true,
}

// Build everything in package.json
await bundle('', options)

// Build one file
await bundle('./src/foo.ts', {
  file: './dist/foo.js',
  format: 'esm',
})`}</CodeBlock>
            <Table
              head={['Option', 'Type']}
              rows={[
                [<code>file</code>, 'string'],
                [<code>format</code>, "'esm' | 'cjs' | 'iife' | 'umd' | …"],
                [<code>cwd</code>, 'string'],
                [<code>target</code>, "string, 'es2022' by default"],
                [<code>runtime</code>, "'browser' | 'node'"],
                [
                  <code>external</code>,
                  'string[], or null to bundle every dependency',
                ],
                [<code>env</code>, 'string[]'],
                [
                  <code>dts</code>,
                  'false to skip types, or { respectExternal: true } for --dts-bundle',
                ],
                [<code>tsconfig</code>, 'string'],
                [<code>minify</code>, 'boolean'],
                [<code>sourcemap</code>, 'boolean'],
                [
                  <code>clean</code>,
                  'boolean; off by default, unlike in the CLI',
                ],
                [<code>watch</code>, 'boolean'],
                [<code>unbundle</code>, 'boolean'],
                [<code>onSuccess</code>, 'shell command or function'],
              ]}
            />
          </>
        ),
      },
    ],
  },
]

const sectionIds = groups.flatMap((group) =>
  group.sections.map((section) => section.id),
)

/** The section being read: the last one whose heading passed the top. */
function useActiveSection() {
  const [active, setActive] = useState('')

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2
      setActive(
        (atBottom
          ? sectionIds.at(-1)
          : sectionIds.findLast(
              (id) =>
                document.getElementById(id)!.getBoundingClientRect().top <= 120,
            )) ?? '',
      )
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return active
}

export function TableOfContents() {
  const active = useActiveSection()
  const navRef = useRef<HTMLElement>(null)

  // Keep the active link visible when the sidebar itself scrolls.
  useEffect(() => {
    const nav = navRef.current
    const link = nav?.querySelector('[aria-current]')
    if (!nav || !link || nav.scrollHeight <= nav.clientHeight) return
    const navBox = nav.getBoundingClientRect()
    const linkBox = link.getBoundingClientRect()
    if (linkBox.top < navBox.top) {
      nav.scrollTop -= navBox.top - linkBox.top + 24
    } else if (linkBox.bottom > navBox.bottom) {
      nav.scrollTop += linkBox.bottom - navBox.bottom + 24
    }
  }, [active])

  return (
    <nav ref={navRef} className="doc-toc" aria-label="Documentation">
      {groups.map((group) => (
        <div key={group.id}>
          <a className="doc-toc-group" href={`#${group.id}`}>
            {group.title}
          </a>
          <ul>
            {group.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  aria-current={section.id === active ? 'location' : undefined}
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function Docs() {
  return (
    <>
      {groups.map((group) => (
        <section key={group.id}>
          <MarkdownTitle id={group.id} title={`# ${group.title}`} />
          {group.sections.map((section) => (
            <section key={section.id} className="doc-section">
              <MarkdownTitle
                id={section.id}
                title={`## ${section.title}`}
                href={`#${section.id}`}
              />
              <div className="doc-body">{section.body}</div>
            </section>
          ))}
          <BlockSpacer />
        </section>
      ))}
    </>
  )
}
