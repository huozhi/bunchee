import '../reset.css'
import '../globals.css'
import React from 'react'
import { TerminalAnimation } from '../components/terminal-animation'
import { SlotMachineText } from '../components/slot-machine-text'
import { Docs, TableOfContents } from '../components/docs'
import { BlockSpacer, Comment, MarkdownTitle, Prompt } from '../components/ui'

export default function Page() {
  return (
    <div className="site-shell">
      <title>bunchee</title>
      <meta
        name="description"
        content="Zero-config TypeScript & JavaScript library bundler"
      />
      <div className="mx-auto max-w-[600px] px-4 pt-6">
        <TerminalBody />
        <footer className="mx-auto max-w-4xl px-4 py-2 text-xs text-black/40">
          <p>
            <a href="https://github.com/huozhi/bunchee">github</a>
            {` · `}
            <a href="https://x.com/huozhi">x.com</a>
            {` · `}
            <a href="https://github.com/huozhi">huozhi</a>
          </p>
        </footer>
      </div>
    </div>
  )
}

function TerminalBody() {
  return (
    <div className="terminal-grid-bg py-4 flex flex-col items-stretch">
      <Intro />
      <BlockSpacer />
      <Prompt>npm install --save-dev bunchee typescript</Prompt>
      <BlockSpacer />
      <TerminalAnimation
        text="cat package.json"
        logs={`{
  "name": "coffee",
  "type": "module",
  "main": "./dist/index.js",
  "scripts": {
    "build": "bunchee"
  }
}`}
      />
      <BlockSpacer />
      <TerminalAnimation
        text="npm run build"
        logs={`Exports  File             Size\n.        dist/index.js    5.6 kB`}
        spinnerText="Building"
        lineByLine
        delay={600}
      />
      <BlockSpacer />
      <MarkdownTitle title="# Why bunchee?" />
      <Comment> - Zero config - package.json as config</Comment>
      <Comment> - Auto-generates TypeScript declarations</Comment>
      <Comment> - Supports ESM, CJS, or dual packages</Comment>
      <Comment> - Tree-shakeable and monorepo friendly</Comment>
      <BlockSpacer />
      <MarkdownTitle title="# Perfect for" />
      <Comment> - npm packages and component libraries</Comment>
      <Comment> - Node.js tools, CLI apps, and utilities</Comment>
      <Comment> - Monorepo workspaces with shared packages</Comment>
      <BlockSpacer />
      <div className="my-2 h-px bg-white/10" />
      <BlockSpacer />
      <LatestRelease />
      <BlockSpacer />
      <div className="my-2 h-px bg-white/10" />
      <BlockSpacer />
      <TableOfContents />
      <BlockSpacer />
      <Docs />
    </div>
  )
}

function LatestRelease() {
  return (
    <section
      id="latest-release"
      data-release="v7.2.0"
      aria-labelledby="latest-release-title"
    >
      <MarkdownTitle
        id="latest-release-title"
        title="# Latest release — bunchee v7.2.0"
        href="https://github.com/huozhi/bunchee/releases/tag/v7.2.0"
      />
      <Comment>- Built-in declaration bundler and SWC plugin</Comment>
      <Comment>- Reads tsconfig.json without loading TypeScript</Comment>
      <Comment>- Supports TypeScript 7.1</Comment>

      <details className="mt-3 pl-2 text-sm text-black/80">
        <summary className="cursor-pointer">
          <span className="ml-1 font-bold">Migrating from bunchee 6</span>
        </summary>
        <div className="pt-2 pl-4 text-black/70">
          <ul className="space-y-1 pl-4">
            <li>Use Node.js 22.12 or newer.</li>
            <li>
              Expect ES2022 output by default; see{' '}
              <a href="#targets">Syntax target</a> to change it.
            </li>
            <li>
              Import bunchee&apos;s Node.js API with ESM <code>import</code>{' '}
              instead of <code>require()</code>.
            </li>
            <li>
              <code>bunchee prepare</code> now generates ESM-only packages; pass{' '}
              <code>--cjs</code> for dual ESM and CommonJS output.
            </li>
            <li>
              Replace the removed <code>--prepare</code> build flag with the{' '}
              <code>bunchee prepare</code> command.
            </li>
          </ul>
          <p className="mt-3 mb-0 text-xs">
            <a href="https://github.com/huozhi/bunchee/blob/main/docs/MIGRATION.md">
              Complete migration guide
            </a>
            {` · `}
            <a href="/llms.txt">Plain-text docs for agents</a>
          </p>
        </div>
      </details>
    </section>
  )
}

function Intro() {
  return (
    <div className="text-sm leading-relaxed px-4">
      <div className="mb-1 text-[#000]">
        <h1 className="font-bold">
          <SlotMachineText text="bunchee" />
        </h1>
      </div>
      <div className="text-black/80">
        Zero-config bundler for JS/TS packages — use your package.json as the
        config.
      </div>
    </div>
  )
}
