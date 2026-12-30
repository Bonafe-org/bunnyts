"use client"

/**
 * An interactive lesson's exercise: an editor, and a Check button that sends the lesson's
 * requests to the reader's code and marks what came back. The code runs in the playground's
 * sandbox on the real `@bunnyts/core`; a check passes only if the app really answers that way.
 */
import { Check, Play, RotateCcw, X } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { useUi } from "@/components/i18n/locale-context"
import { fill } from "@/lib/i18n/paths"
import { type CheckResult, evaluateChecks, type Exercise } from "@/lib/learn/types"
import type { PlaygroundLog, PlaygroundProject } from "@/lib/playground/protocol"
import { createSandbox, type Sandbox } from "@/lib/playground/sandbox-client"
import { encodeProjectHash } from "@/lib/playground/share"
import { markComplete, useProgress } from "./progress"

function EditorLoading() {
  return <p className="pg-loading">{useUi().copy.learn.runner.loadingEditor}</p>
}

const CodeEditor = dynamic(() => import("@/components/playground/code-editor"), {
  ssr: false,
  loading: () => <EditorLoading />,
})

interface Marked {
  readonly results: readonly CheckResult[]
  readonly logs: readonly PlaygroundLog[]
}

export function LessonRunner({
  lessonId,
  exercise,
  next,
}: {
  readonly lessonId: string
  readonly exercise: Exercise
  readonly next?: { readonly href: string; readonly title: string }
}) {
  const [project, setProject] = useState<PlaygroundProject>(exercise.starter)
  const [activeFile, setActiveFile] = useState(exercise.starter.entry)
  /** Changes when the editor's contents are replaced from outside it. */
  const [revision, setRevision] = useState(0)
  const [marked, setMarked] = useState<Marked | null>(null)
  /** The code was edited after the marks on screen were given. */
  const [stale, setStale] = useState(false)
  const [running, setRunning] = useState(false)
  /** The reader's own code, set aside while the solution is on screen. */
  const [setAside, setSetAside] = useState<PlaygroundProject | null>(null)
  const sandbox = useRef<Sandbox | null>(null)
  const latest = useRef(project)
  latest.current = project
  const completed = useProgress().completed.includes(lessonId)
  const { copy } = useUi()
  const text = copy.learn.runner
  const { lessonComplete } = copy.learn

  useEffect(() => {
    const created = createSandbox()
    sandbox.current = created
    return () => {
      created.dispose()
      sandbox.current = null
    }
  }, [])

  const replace = useCallback((nextProject: PlaygroundProject) => {
    setProject(nextProject)
    setActiveFile(nextProject.entry)
    setRevision((value) => value + 1)
    setStale(true)
  }, [])

  const check = useCallback(async () => {
    if (!sandbox.current) return
    setRunning(true)
    const result = await sandbox.current.run(
      latest.current,
      exercise.checks.map((item) => item.request),
      // Every check starts from a newly built app, so marks do not depend on earlier runs.
      { fresh: true },
    )
    const results = evaluateChecks(exercise.checks, result.outcomes)
    setMarked({ results, logs: result.outcomes.flatMap((outcome) => outcome.logs) })
    setStale(false)
    setRunning(false)
    if (results.every((item) => item.passed)) markComplete(lessonId)
  }, [exercise.checks, lessonId])

  const changeFile = useCallback((path: string, value: string) => {
    setProject((before) => ({ ...before, files: { ...before.files, [path]: value } }))
    setStale(true)
  }, [])

  const passed = marked?.results.filter((item) => item.passed).length ?? 0
  const allPassed = marked !== null && !stale && passed === exercise.checks.length
  const files = Object.keys(project.files)

  return (
    <section className="lr-shell" aria-label={text.exercise}>
      <div className="lr-head">
        <div className="pg-tabs" role="tablist" aria-label={text.files}>
          {files.map((path) => (
            <span key={path} className="pg-tab" data-active={path === activeFile || undefined}>
              <button
                type="button"
                role="tab"
                aria-selected={path === activeFile}
                onClick={() => setActiveFile(path)}
              >
                {path.replace(/^src\//, "")}
              </button>
            </span>
          ))}
        </div>
        <div className="pg-actions">
          <button
            type="button"
            className="p-chip pg-action"
            onClick={() => {
              setSetAside(null)
              replace(exercise.starter)
            }}
          >
            <RotateCcw aria-hidden="true" className="h-3 w-3" /> {text.reset}
          </button>
          <button
            type="button"
            className="p-chip pg-action"
            aria-pressed={setAside !== null}
            onClick={() => {
              if (setAside) {
                replace(setAside)
                setSetAside(null)
              } else {
                setSetAside(latest.current)
                replace(exercise.solution)
              }
            }}
          >
            {setAside ? text.backToCode : text.showSolution}
          </button>
        </div>
      </div>

      <div className="lr-editor">
        <CodeEditor
          path={activeFile}
          value={project.files[activeFile] ?? ""}
          revision={revision}
          onChange={changeFile}
          onRun={() => void check()}
        />
      </div>

      <div className="lr-bar">
        <button type="button" className="pg-send" disabled={running} onClick={() => void check()}>
          <Play aria-hidden="true" className="h-3.5 w-3.5" />
          {running ? text.checking : text.check}
        </button>
        <p className="lr-status" role="status">
          {marked === null
            ? fill(text.checks, { count: exercise.checks.length })
            : stale
              ? text.changed
              : fill(text.pass, { passed, total: exercise.checks.length })}
        </p>
        <Link href={`/playground${encodeProjectHash(project)}`} className="pg-link lr-open">
          {text.openPlayground}
        </Link>
      </div>

      <div className="lr-results">
        <ol className="lr-checks" data-stale={stale || undefined}>
          {exercise.checks.map((item, index) => {
            const result = marked?.results[index]
            const state = result ? (result.passed ? "pass" : "fail") : "idle"
            return (
              <li key={item.label} data-state={state}>
                <span className="lr-mark" aria-hidden="true">
                  {state === "pass" ? (
                    <Check className="h-3 w-3" />
                  ) : state === "fail" ? (
                    <X className="h-3 w-3" />
                  ) : null}
                </span>
                <div>
                  <p>
                    <span className="sr-only">
                      {state === "pass"
                        ? `${text.passed} `
                        : state === "fail"
                          ? `${text.failed} `
                          : ""}
                    </span>
                    {item.label}
                  </p>
                  <code>
                    {item.request.method} {item.request.path}
                  </code>
                  {result?.detail ? <p className="lr-detail">{result.detail}</p> : null}
                </div>
              </li>
            )
          })}
        </ol>

        {marked && marked.logs.length > 0 ? (
          <details className="lr-console">
            <summary>{fill(text.console, { count: marked.logs.length })}</summary>
            <ol className="pg-console">
              {marked.logs.map((log, index) => (
                <li key={`${index}:${log.text.slice(0, 24)}`} data-level={log.level}>
                  {log.text}
                </li>
              ))}
            </ol>
          </details>
        ) : null}

        {allPassed || completed ? (
          <p className="l-done lr-done" data-done>
            <Check aria-hidden="true" className="h-3.5 w-3.5" /> {lessonComplete}
            {next ? (
              <Link href={next.href} className="pg-link">
                {fill(text.nextLesson, { title: next.title })}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
    </section>
  )
}
