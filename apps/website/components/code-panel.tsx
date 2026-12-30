import { CopyButton } from "./copy-button"

export interface CodePanelProps {
  readonly code: string
  readonly filename?: string
  readonly copyText?: string
  /** Pre-highlighted `<pre><code>` markup from `highlightCode`; plain text renders without it. */
  readonly html?: string
  /** The copy button's text in another language; English when left out. */
  readonly labels?: { readonly copy: string; readonly copied: string; readonly copyCode: string }
}

export function CodePanel({ code, filename, copyText, html, labels }: CodePanelProps) {
  return (
    <div className="code-panel overflow-hidden border border-white/4.5 bg-bg-deep">
      <div className="flex items-center justify-between border-b border-white/[0.035] px-4 py-2">
        <span className="font-mono text-[11px] text-zinc-500">{filename ?? "code"}</span>
        <CopyButton
          text={copyText ?? code}
          label={labels?.copyCode ?? "Copy code"}
          filename={filename ?? "code"}
          labels={labels}
        />
      </div>

      {html ? (
        // Shiki escapes the source, and the source is this repository's own MDX.
        <div className="code-block" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="code-highlight overflow-x-auto px-4 py-4 text-[12.5px] leading-[1.65] text-zinc-200">
          <code className="code-highlight">{code}</code>
        </pre>
      )}
    </div>
  )
}
