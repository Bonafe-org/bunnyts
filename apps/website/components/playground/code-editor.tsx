"use client"

/** The playground's CodeMirror editor. Loaded on demand; keeps undo history per file. */
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { javascript } from "@codemirror/lang-javascript"
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { useEffect, useRef } from "react"

export interface CodeEditorProps {
  /** The file being edited; switching it keeps each file's history. */
  readonly path: string
  readonly value: string
  /** Changes when the files were replaced from outside (a template, a reset). */
  readonly revision: number
  readonly onChange: (path: string, value: string) => void
  readonly onRun: () => void
}

/**
 * GitHub's default colors, as in the docs' code blocks (`--code-*` in `app/platform.css`).
 * The mapping follows GitHub's themes: operators take the keyword color, type and class names
 * the entity color, and plain variables, properties and punctuation the foreground.
 */
const HIGHLIGHT = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.operator],
    color: "var(--code-keyword)",
  },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "var(--code-string)" },
  { tag: [tags.comment], color: "var(--code-comment)" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--code-constant)" },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    color: "var(--code-function)",
  },
  { tag: [tags.typeName, tags.className, tags.namespace], color: "var(--code-entity)" },
  {
    tag: [tags.propertyName, tags.variableName, tags.punctuation, tags.bracket],
    color: "var(--code-foreground)",
  },
])

const THEME = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--code-foreground)",
    backgroundColor: "transparent",
    fontSize: "13px",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.65" },
  ".cm-content": { padding: "0.75rem 0", caretColor: "var(--p-accent)" },
  ".cm-gutters": {
    // Opaque, so a long line scrolled sideways passes under the line numbers.
    backgroundColor: "var(--p-bg)",
    color: "var(--p-subtle)",
    border: "none",
    paddingLeft: "0.25rem",
  },
  ".cm-activeLine": { backgroundColor: "var(--p-hover)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--p-text)" },
  ".cm-cursor": { borderLeftColor: "var(--p-accent)", borderLeftWidth: "2px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in srgb, var(--p-accent) 28%, transparent)",
  },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--p-line-strong)",
  },
})

export default function CodeEditor({ path, value, revision, onChange, onRun }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const states = useRef(new Map<string, EditorState>())
  const shown = useRef({ path, revision })
  // The editor outlives renders; it reads the latest callbacks and file through this ref.
  const latest = useRef({ path, onChange, onRun })
  latest.current = { path, onChange, onRun }

  const createState = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        indentUnit.of("  "),
        EditorState.tabSize.of(2),
        javascript({ typescript: true }),
        syntaxHighlighting(HIGHLIGHT),
        THEME,
        EditorView.contentAttributes.of({ "aria-label": "Source code", spellcheck: "false" }),
        keymap.of([
          {
            key: "Mod-Enter",
            run: () => {
              latest.current.onRun()
              return true
            },
          },
          // Escape then Tab leaves the editor, so Tab can indent without trapping the keyboard.
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            latest.current.onChange(latest.current.path, update.state.doc.toString())
          }
        }),
      ],
    })

  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({ parent: host.current, state: createState(value) })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
    // Mounted once: later changes of file or content go through the effect below.
  }, [])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const previous = shown.current
    if (previous.revision !== revision) {
      states.current.clear()
      editor.setState(createState(value))
    } else if (previous.path !== path) {
      states.current.set(previous.path, editor.state)
      editor.setState(states.current.get(path) ?? createState(value))
    }
    shown.current = { path, revision }
    // `value` is read only when the file or revision changes; typing must not reset the state.
  }, [path, revision])

  return <div ref={host} className="pg-editor" />
}
