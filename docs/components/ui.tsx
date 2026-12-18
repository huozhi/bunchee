import React from 'react'

export function BlockSpacer() {
  return <div className="h-4" />
}

export function Prompt({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex text-sm">
      <span className="text-black/40 mr-2">{`➜`}</span>
      <span className="text-[#000]">~/project</span>
      <span className="ml-2 text-black">$</span>
      <span className="ml-2 inline-flex items-center">
        <span className="text-black/60">{children}</span>
      </span>
    </div>
  )
}

export function Comment({ children }: { children: React.ReactNode }) {
  return <div className="pl-2 text-sm text-black/80">{children}</div>
}

export function MarkdownTitle({
  title,
  id,
  href,
}: {
  title: string
  id?: string
  href?: string
}) {
  const [, hashes, titleText] = title.match(/^(#+)\s+(.+)$/) ?? ['', '#', title]
  return (
    <div
      id={id}
      role="heading"
      // The page's h1 is the package name, so `#` starts at level 2.
      aria-level={hashes.length + 1}
      className="doc-heading pl-2 text-sm"
    >
      <span className="text-black/40">{hashes} </span>
      <span className="text-black/90 font-bold">
        {href ? (
          <a className="markdown-title-link" href={href}>
            {titleText}
          </a>
        ) : (
          titleText
        )}
      </span>
    </div>
  )
}

export function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="doc-code" tabIndex={0}>
      <code>{children}</code>
    </pre>
  )
}

export function Table({
  head,
  rows,
}: {
  head: string[]
  rows: React.ReactNode[][]
}) {
  return (
    <div className="doc-table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
