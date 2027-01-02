"use client"

/** The function's syntax tree beside its source; choosing in one shows the place in the other. */
import { FileTree } from "@heroui-pro/react/file-tree"
import { useMemo, useState } from "react"
import type { LabNode, LabScenario } from "@/lib/akasha/model"
import { type CodeMark, CodeView } from "./code-text"
import { useLab } from "./lab-context"

/** Nodes are named by the way to them: `0.2.1`. */
function collect(node: LabNode, path: string, into: Map<string, LabNode>): Map<string, LabNode> {
  into.set(path, node)
  node.children.forEach((child, index) => collect(child, `${path}.${index}`, into))
  return into
}

const parentsOf = (path: string): string[] =>
  path.split(".").map((_, index, parts) => parts.slice(0, index + 1).join("."))

function Branch({ node, path }: { readonly node: LabNode; readonly path: string }) {
  return (
    <FileTree.Item
      id={path}
      textValue={`${node.kind} ${node.label ?? ""}`}
      title={
        <span className="ak-node">
          {node.kind}
          {node.label !== undefined ? <code>{node.label}</code> : null}
        </span>
      }
    >
      {node.children.map((child, index) => (
        <Branch key={index} node={child} path={`${path}.${index}`} />
      ))}
    </FileTree.Item>
  )
}

export function TreeView({ scenario }: { readonly scenario: LabScenario }) {
  const { copy, palette } = useLab()
  const nodes = useMemo(() => collect(scenario.tree, "0", new Map()), [scenario])
  const initial = useMemo(() => {
    const [place] = scenario.opportunities
    const found = [...nodes].find(
      ([, node]) => node.start === place?.range.start && node.end === place.range.end,
    )
    return found?.[0] ?? "0"
  }, [nodes, scenario])
  const [selected, setSelected] = useState(initial)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(parentsOf(initial)))

  const reveal = (path: string) => {
    setSelected(path)
    setExpanded((open) => new Set([...open, ...parentsOf(path)]))
  }
  const pick = (offset: number) => {
    let best: string | undefined
    for (const [path, node] of nodes) {
      // Children come after their parents, so the last that fits is the deepest.
      if (node.start <= offset && offset < node.end) best = path
    }
    if (best !== undefined) reveal(best)
  }

  const node = nodes.get(selected)
  const marks: CodeMark[] = scenario.opportunities.map(({ range }) => ({
    start: range.start,
    end: range.end,
    tone: "found",
  }))
  if (node) marks.push({ start: node.start, end: node.end, tone: "selected" })

  return (
    <div className="ak-stack">
      <p>{copy.tree.text}</p>
      <div className="ak-columns">
        <div className="ak-tree">
          <FileTree
            aria-label={copy.tree.label}
            disallowEmptySelection
            expandedKeys={expanded}
            selectedKeys={[selected]}
            selectionBehavior="replace"
            selectionMode="single"
            size="sm"
            onExpandedChange={(keys) => setExpanded(new Set([...keys].map(String)))}
            onSelectionChange={(keys) => {
              const [key] = keys === "all" ? [] : keys
              if (key !== undefined) setSelected(String(key))
            }}
          >
            <Branch node={scenario.tree} path="0" />
          </FileTree>
        </div>
        <div className="ak-stack">
          <CodeView
            code={scenario.source}
            palette={palette}
            title={scenario.file.split("/").at(-1) ?? scenario.file}
            marks={marks}
            onPick={pick}
          />
          {scenario.opportunities.length > 0 ? (
            <section>
              <h3>{copy.tree.places}</h3>
              <div className="ak-choices">
                {scenario.opportunities.map(({ range, ruleId, summary }) => (
                  <button
                    key={`${range.start} ${ruleId}`}
                    type="button"
                    aria-pressed={node?.start === range.start && node.end === range.end}
                    onClick={() => {
                      const match = [...nodes].find(
                        ([, n]) => n.start === range.start && n.end === range.end,
                      )
                      if (match) reveal(match[0])
                    }}
                  >
                    <code className="ak-name">{ruleId}</code>
                    <span>{summary}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
