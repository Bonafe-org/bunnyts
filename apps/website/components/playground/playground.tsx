"use client"

/**
 * The playground: edit a small BunnyTS project, send it requests, read the response and the
 * console. The project runs in a sandboxed frame (`lib/playground/sandbox-client.ts`), never in
 * this page and never on the server.
 */
import { Check, Download, Play, Plus, RotateCcw, Share2, X } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type {
  PlaygroundProject,
  PlaygroundRequest,
  RunFailure,
  RunOutcome,
  RunResult,
} from "@/lib/playground/protocol"
import { createSandbox, type Sandbox } from "@/lib/playground/sandbox-client"
import {
  decodeProjectHash,
  encodeProjectHash,
  isValidFilePath,
  localRunSteps,
  MAX_FILES,
  zipProject,
} from "@/lib/playground/share"
import {
  findTemplate,
  PLAYGROUND_TEMPLATES,
  type PlaygroundTemplate,
} from "@/lib/playground/templates"

const CodeEditor = dynamic(() => import("./code-editor"), {
  ssr: false,
  loading: () => <p className="pg-loading">Loading the editor…</p>,
})

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const
const SHARED_ID = "shared"

const PHASE_LABEL: Readonly<Record<RunFailure["phase"], string>> = {
  compile: "Syntax error",
  load: "The app did not load",
  request: "The request failed",
  timeout: "Timed out",
  sandbox: "Sandbox",
}

interface RequestDraft {
  readonly method: string
  readonly path: string
  /** One `Name: value` per line. */
  readonly headers: string
  readonly body: string
}

function draftOf(request: PlaygroundRequest): RequestDraft {
  return {
    method: request.method,
    path: request.path,
    headers: Object.entries(request.headers)
      .map(([name, value]) => `${name}: ${value}`)
      .join("\n"),
    body: request.body ?? "",
  }
}

function requestOf(draft: RequestDraft): PlaygroundRequest {
  const headers: Record<string, string> = {}
  for (const line of draft.headers.split("\n")) {
    const colon = line.indexOf(":")
    if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim()
  }
  return {
    method: draft.method,
    path: draft.path.trim() || "/",
    headers,
    ...(draft.body.trim() ? { body: draft.body } : {}),
  }
}

function prettyBody(outcome: Extract<RunOutcome, { ok: true }>): string {
  const { response } = outcome
  if (response.binary) return `Binary body, ${response.bodyBytes} bytes.`
  if (response.body === "") return "No body."
  const type = response.headers.find(([name]) => name === "content-type")?.[1] ?? ""
  if (/json/i.test(type) && !response.truncated) {
    try {
      return JSON.stringify(JSON.parse(response.body), null, 2)
    } catch {
      return response.body
    }
  }
  return response.body
}

function statusTone(status: number): "ok" | "redirect" | "client" | "server" {
  if (status >= 500) return "server"
  if (status >= 400) return "client"
  if (status >= 300) return "redirect"
  return "ok"
}

function initialState(): { template: PlaygroundTemplate; shared: PlaygroundProject | undefined } {
  return { template: PLAYGROUND_TEMPLATES[0]!, shared: undefined }
}

export function Playground() {
  const [templateId, setTemplateId] = useState(initialState().template.id)
  const [project, setProject] = useState<PlaygroundProject>(initialState().template)
  const [activeFile, setActiveFile] = useState(initialState().template.entry)
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState<RequestDraft>(draftOf(initialState().template.samples[0]!))
  const [result, setResult] = useState<RunResult | null>(null)
  const [running, setRunning] = useState(false)
  const [tab, setTab] = useState<"body" | "headers" | "console">("body")
  const [notice, setNotice] = useState("")
  const [newFile, setNewFile] = useState<string | null>(null)
  const sandbox = useRef<Sandbox | null>(null)
  // The latest project and request, for callbacks that must not go stale (the editor's keymap).
  const live = useRef({ project, draft })
  live.current = { project, draft }

  const template = findTemplate(templateId)

  const send = useCallback(async (request?: PlaygroundRequest, fresh = false) => {
    if (!sandbox.current) return
    setRunning(true)
    const outcome = await sandbox.current.run(
      live.current.project,
      [request ?? requestOf(live.current.draft)],
      { fresh },
    )
    setResult(outcome)
    setRunning(false)
    const first = outcome.outcomes[0]
    // An error is the thing to read, so it is shown wherever the reader was.
    if (first && !first.ok) setTab("body")
  }, [])

  const load = useCallback(
    (next: PlaygroundProject, id: string, firstRequest: PlaygroundRequest | undefined) => {
      setTemplateId(id)
      setProject(next)
      setActiveFile(next.entry)
      setRevision((count) => count + 1)
      setResult(null)
      const nextDraft = draftOf(firstRequest ?? { method: "GET", path: "/", headers: {} })
      setDraft(nextDraft)
      live.current = { project: next, draft: nextDraft }
      void send(requestOf(nextDraft), true)
    },
    [send],
  )

  // One sandbox for the life of the page; the first response appears without a click.
  useEffect(() => {
    sandbox.current = createSandbox()
    const params = new URLSearchParams(window.location.search)
    const shared = decodeProjectHash(window.location.hash)
    const chosen = findTemplate(params.get("template")) ?? PLAYGROUND_TEMPLATES[0]!
    if (shared) load(shared.project, SHARED_ID, shared.request)
    else load(chosen, chosen.id, chosen.samples[0])
    if (window.location.hash && !shared) {
      setNotice("That shared link could not be read, so this is the default project.")
    }
    return () => {
      sandbox.current?.dispose()
      sandbox.current = null
    }
  }, [load])

  const flash = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice((current) => (current === message ? "" : current)), 4000)
  }

  const changeFile = useCallback((path: string, source: string) => {
    setProject((current) => ({ ...current, files: { ...current.files, [path]: source } }))
  }, [])

  const chooseTemplate = (id: string) => {
    const next = findTemplate(id)
    if (!next) return
    window.history.replaceState(null, "", `${window.location.pathname}?template=${next.id}`)
    load(next, next.id, next.samples[0])
  }

  const reset = () => {
    sandbox.current?.reset()
    if (template) load(template, template.id, template.samples[0])
    else void send(undefined, true)
  }

  const share = async () => {
    const hash = encodeProjectHash(project, requestOf(draft))
    window.history.replaceState(null, "", `${window.location.pathname}${hash}`)
    try {
      await navigator.clipboard.writeText(window.location.href)
      flash("Link copied. It holds the whole project; nothing is uploaded.")
    } catch {
      flash("The link is in the address bar. Copy it from there.")
    }
  }

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(zipProject(project))], { type: "application/zip" }),
    )
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "bunny-playground.zip"
    anchor.click()
    URL.revokeObjectURL(url)
    flash("Downloaded. The README inside has the commands to run it with Bun.")
  }

  const addFile = () => {
    const path = (newFile ?? "").trim()
    if (!isValidFilePath(path) || !path.startsWith("src/")) {
      flash("Name it like src/routes/users.ts: under src/, letters, digits, dashes, ending in .ts.")
      return
    }
    if (Object.hasOwn(project.files, path)) {
      flash(`${path} already exists.`)
      return
    }
    if (Object.keys(project.files).length >= MAX_FILES) {
      flash(`A project holds at most ${MAX_FILES} files.`)
      return
    }
    setProject({ ...project, files: { ...project.files, [path]: "" } })
    setActiveFile(path)
    setNewFile(null)
  }

  const removeFile = (path: string) => {
    const { [path]: _removed, ...files } = project.files
    setProject({ ...project, files })
    if (activeFile === path) setActiveFile(project.entry)
    // Its editor history goes with it.
    setRevision((count) => count + 1)
  }

  const outcome = result?.outcomes[0]
  const logs = outcome?.logs ?? []
  const runSteps = useMemo(() => localRunSteps(project), [project])

  return (
    <div className="pg-shell">
      <div className="pg-bar">
        <label className="pg-select">
          <span className="sr-only">Template</span>
          <select value={templateId} onChange={(event) => chooseTemplate(event.target.value)}>
            {templateId === SHARED_ID ? <option value={SHARED_ID}>Shared project</option> : null}
            {PLAYGROUND_TEMPLATES.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.title}
              </option>
            ))}
          </select>
        </label>
        <p className="pg-summary">
          {template ? (
            <>
              {template.summary.replaceAll("`", "")}{" "}
              <Link href={template.docs} className="pg-link">
                Read the guide
              </Link>
            </>
          ) : (
            "A project opened from a shared link."
          )}
        </p>
        <div className="pg-actions">
          <button type="button" className="p-chip pg-action" onClick={reset}>
            <RotateCcw aria-hidden="true" className="h-3 w-3" /> Reset
          </button>
          <button type="button" className="p-chip pg-action" onClick={share}>
            <Share2 aria-hidden="true" className="h-3 w-3" /> Share
          </button>
          <button type="button" className="p-chip pg-action" onClick={download}>
            <Download aria-hidden="true" className="h-3 w-3" /> Download
          </button>
        </div>
      </div>
      <p className="pg-notice" role="status">
        {notice}
      </p>

      <div className="pg-main">
        <section className="pg-pane" aria-label="Source">
          <div className="pg-tabs" role="tablist" aria-label="Files">
            {Object.keys(project.files).map((path) => (
              <span key={path} className="pg-tab" data-active={path === activeFile || undefined}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={path === activeFile}
                  onClick={() => setActiveFile(path)}
                >
                  {path.replace(/^src\//, "")}
                </button>
                {path !== project.entry ? (
                  <button
                    type="button"
                    className="pg-tab-close"
                    aria-label={`Delete ${path}`}
                    onClick={() => removeFile(path)}
                  >
                    <X aria-hidden="true" className="h-3 w-3" />
                  </button>
                ) : null}
              </span>
            ))}
            {newFile === null ? (
              <button
                type="button"
                className="pg-tab-add"
                aria-label="New file"
                onClick={() => setNewFile("src/")}
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            ) : (
              <form
                className="pg-new-file"
                onSubmit={(event) => {
                  event.preventDefault()
                  addFile()
                }}
              >
                <input
                  // The reader asked for this field by pressing "New file".
                  autoFocus
                  aria-label="New file path"
                  value={newFile}
                  spellCheck={false}
                  onChange={(event) => setNewFile(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setNewFile(null)
                  }}
                />
                <button type="submit" aria-label="Create file">
                  <Check aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
          <CodeEditor
            path={activeFile}
            value={project.files[activeFile] ?? ""}
            revision={revision}
            onChange={changeFile}
            onRun={() => void send()}
          />
        </section>

        <section className="pg-pane" aria-label="Request and response">
          <form
            className="pg-request"
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
          >
            <div className="pg-request-line">
              <label className="pg-select pg-method">
                <span className="sr-only">Method</span>
                <select
                  value={draft.method}
                  onChange={(event) => setDraft({ ...draft, method: event.target.value })}
                >
                  {METHODS.map((method) => (
                    <option key={method}>{method}</option>
                  ))}
                </select>
              </label>
              <input
                className="pg-path"
                aria-label="Path"
                value={draft.path}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setDraft({ ...draft, path: event.target.value })}
              />
              <button type="submit" className="pg-send" disabled={running}>
                <Play aria-hidden="true" className="h-3.5 w-3.5" />
                {running ? "Running" : "Send"}
              </button>
            </div>

            {template ? (
              <div className="pg-chips" role="group" aria-label="Sample requests">
                {template.samples.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    className="p-chip"
                    onClick={() => {
                      const next = draftOf(sample)
                      setDraft(next)
                      live.current = { ...live.current, draft: next }
                      void send(requestOf(next))
                    }}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="pg-fields">
              <label>
                <span className="p-nav-heading !px-0">Headers</span>
                <textarea
                  rows={2}
                  value={draft.headers}
                  spellCheck={false}
                  placeholder="content-type: application/json"
                  onChange={(event) => setDraft({ ...draft, headers: event.target.value })}
                />
              </label>
              <label>
                <span className="p-nav-heading !px-0">Body</span>
                <textarea
                  rows={2}
                  value={draft.body}
                  spellCheck={false}
                  placeholder="Sent with every method except GET and HEAD"
                  onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                />
              </label>
            </div>
          </form>

          <div className="pg-response" aria-live="polite">
            <div className="pg-response-bar">
              {outcome?.ok ? (
                <>
                  <span className="pg-status" data-tone={statusTone(outcome.response.status)}>
                    {outcome.response.status}
                  </span>
                  <span>{outcome.response.durationMs} ms</span>
                  <span>{outcome.response.bodyBytes} bytes</span>
                </>
              ) : outcome ? (
                <span className="pg-status" data-tone="server">
                  {PHASE_LABEL[outcome.error.phase]}
                </span>
              ) : (
                <span>{running ? "Starting the sandbox…" : "No response yet."}</span>
              )}
              <div className="pg-response-tabs" role="tablist" aria-label="Response">
                {(["body", "headers", "console"] as const).map((name) => (
                  <button
                    key={name}
                    type="button"
                    role="tab"
                    aria-selected={tab === name}
                    onClick={() => setTab(name)}
                  >
                    {name === "console" && logs.length > 0 ? `console (${logs.length})` : name}
                  </button>
                ))}
              </div>
            </div>

            {tab === "console" ? (
              logs.length > 0 ? (
                <ol className="pg-console">
                  {logs.map((log, index) => (
                    <li key={index} data-level={log.level}>
                      {log.text}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="pg-empty">
                  Nothing was printed. <code>console.log()</code> in a handler shows up here.
                </p>
              )
            ) : outcome && !outcome.ok ? (
              <div className="pg-error">
                <p>{outcome.error.message}</p>
                {outcome.error.file ? (
                  <button
                    type="button"
                    className="pg-link"
                    onClick={() => setActiveFile(outcome.error.file!)}
                  >
                    {outcome.error.file}
                    {outcome.error.line ? `, line ${outcome.error.line}` : ""}
                  </button>
                ) : null}
              </div>
            ) : outcome?.ok && tab === "headers" ? (
              <dl className="pg-headers">
                {outcome.response.headers.map(([name, value], index) => (
                  <div key={`${name}:${index}`}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : outcome?.ok ? (
              <>
                <pre className="pg-body">{prettyBody(outcome)}</pre>
                {outcome.response.truncated ? (
                  <p className="pg-empty">Only the first 200 KB of the body is shown.</p>
                ) : null}
              </>
            ) : (
              <p className="pg-empty">Send a request to see what the app answers.</p>
            )}
          </div>

          {result && result.routes.length > 0 ? (
            <div className="pg-routes">
              <span className="p-nav-heading !px-0">Routes in this app</span>
              <div className="pg-chips">
                {result.routes.map((route) => (
                  <button
                    key={`${route.method} ${route.path}`}
                    type="button"
                    className="p-chip"
                    onClick={() => setDraft({ ...draft, method: route.method, path: route.path })}
                  >
                    {route.method} {route.path}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <details className="pg-about">
        <summary>How this runs, and what it cannot do</summary>
        <div>
          <p>
            Your code runs in this browser tab, in a worker inside a sandboxed frame with no network
            and no access to this site. It is the real <code>@bunnyts/core</code>: the playground
            calls <code>app.fetch()</code> with the request you build, exactly as a test would.
            Nothing is sent to a server.
          </p>
          <p>
            Types are stripped, not checked. A run is stopped after five seconds.{" "}
            <code>.listen()</code>, WebSockets, files, SQLite and Redis need Bun, and only these
            packages can be imported: <code>@bunnyts/core</code>, <code>cors</code>,{" "}
            <code>etag</code>, <code>auth</code>, <code>openapi</code>, <code>openapi-valibot</code>
            , and <code>valibot</code>. ETag values differ from Bun's.
          </p>
          <p>To run this project with Bun, download it or use these commands:</p>
          <pre className="pg-body">{runSteps.join("\n")}</pre>
        </div>
      </details>
    </div>
  )
}
