"use client"

/** The React Flow canvas for the Architecture Explorer. Loaded only on `/explorer`. */
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react"
import { useEffect, useMemo, useRef, useState } from "react"
import "@xyflow/react/dist/style.css"
import type { ExplorerEdge, ExplorerNode, ExplorerView } from "@/lib/architecture"

export interface GraphCanvasProps {
  readonly nodes: readonly ExplorerNode[]
  readonly edges: readonly ExplorerEdge[]
  readonly headings: ExplorerView["headings"]
  /** Vertical graphs connect top to bottom, horizontal ones side to side. */
  readonly direction: "vertical" | "horizontal"
  readonly selectedId: string | null
  /** Nodes to draw at full strength; `null` means all of them. */
  readonly emphasized: ReadonlySet<string> | null
  readonly showImplicit: boolean
  /** Changes when the view should be re-fitted (view switch, reset). */
  readonly fitKey: string
  readonly reducedMotion: boolean
  readonly onSelect: (id: string | null) => void
}

type StageData = {
  readonly label: string
  readonly sublabel: string
  readonly selected: boolean
  readonly faded: boolean
  readonly branch: boolean
}

/** Which sides an edge leaves and enters by, so it never has to loop around its own nodes. */
function edgeHandles(
  source: ExplorerNode,
  target: ExplorerNode,
  direction: GraphCanvasProps["direction"],
): { readonly sourceHandle: string; readonly targetHandle: string } {
  const sideOut = source.x < target.x ? "right-out" : "left-out"
  const sideIn = source.x < target.x ? "left-in" : "right-in"
  if (direction === "horizontal") {
    return { sourceHandle: sideOut, targetHandle: source.x === target.x ? "left-in" : sideIn }
  }
  if (source.x === target.x) return { sourceHandle: "bottom-out", targetHandle: "top-in" }
  if (source.y >= target.y) return { sourceHandle: sideOut, targetHandle: sideIn }
  // A branch to a later row turns one corner: out of the side of the main path and into the
  // top of the branch, or out of the bottom of the branch and into the side of the main path.
  return Math.abs(source.x) > Math.abs(target.x)
    ? { sourceHandle: "bottom-out", targetHandle: sideIn }
    : { sourceHandle: sideOut, targetHandle: "top-in" }
}

function StageNode({ data }: NodeProps<Node<StageData>>) {
  return (
    <div
      className="x-node"
      data-selected={data.selected || undefined}
      data-faded={data.faded || undefined}
      data-branch={data.branch || undefined}
    >
      <Handle id="top-in" type="target" position={Position.Top} />
      <Handle id="left-in" type="target" position={Position.Left} />
      <Handle id="right-in" type="target" position={Position.Right} />
      <span className="x-node-label">{data.label}</span>
      <span className="x-node-sublabel">{data.sublabel}</span>
      <Handle id="bottom-out" type="source" position={Position.Bottom} />
      <Handle id="left-out" type="source" position={Position.Left} />
      <Handle id="right-out" type="source" position={Position.Right} />
    </div>
  )
}

function HeadingNode({ data }: NodeProps<Node<{ readonly text: string }>>) {
  return <div className="x-heading">{data.text}</div>
}

/**
 * Runs `fit` two frames later: after a view switch React Flow needs one frame to render the new
 * nodes and another to measure them, and fitting earlier frames the old ones.
 */
function afterMeasure(fit: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(fit)
  })
  return () => cancelAnimationFrame(frame)
}

const NODE_TYPES = { stage: StageNode, heading: HeadingNode }

function Flow({
  nodes,
  edges,
  headings,
  direction,
  selectedId,
  emphasized,
  showImplicit,
  fitKey,
  reducedMotion,
  onSelect,
}: GraphCanvasProps) {
  const flow = useReactFlow()
  // Set by `onInit`, once React Flow has measured the nodes and can frame them.
  const [measured, setMeasured] = useState(false)

  const selectedAtFit = useRef(selectedId)
  selectedAtFit.current = selectedId

  const neighbors = useMemo(() => {
    if (!selectedId) return null
    const ids = new Set([selectedId])
    for (const edge of edges) {
      if (edge.source === selectedId) ids.add(edge.target)
      if (edge.target === selectedId) ids.add(edge.source)
    }
    return ids
  }, [edges, selectedId])

  const flowNodes = useMemo<Node[]>(
    () => [
      ...headings.map((heading) => ({
        id: `heading:${heading.text}`,
        type: "heading",
        position: { x: heading.x, y: heading.y },
        draggable: false,
        selectable: false,
        focusable: false,
        data: { text: heading.text },
      })),
      ...nodes.map((node) => ({
        id: node.id,
        type: "stage",
        position: { x: node.x, y: node.y },
        draggable: false,
        connectable: false,
        ariaLabel: `${node.label}, ${node.group}`,
        data: {
          label: node.label,
          sublabel: node.sublabel,
          selected: node.id === selectedId,
          faded:
            (neighbors !== null && !neighbors.has(node.id)) ||
            (emphasized !== null && !emphasized.has(node.id)),
          branch: node.group === "Branch",
        } satisfies StageData,
      })),
    ],
    [nodes, headings, selectedId, neighbors, emphasized],
  )

  const flowEdges = useMemo<Edge[]>(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]))
    return edges
      .filter((edge) => {
        const touchesSelection = edge.source === selectedId || edge.target === selectedId
        return edge.kind !== "implicit" || showImplicit || touchesSelection
      })
      .map((edge) => {
        const active = edge.source === selectedId || edge.target === selectedId
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          ...edgeHandles(byId.get(edge.source)!, byId.get(edge.target)!, direction),
          label: edge.label,
          type: direction === "vertical" ? "smoothstep" : "default",
          animated: active && !reducedMotion,
          focusable: false,
          className: [
            "x-edge",
            active ? "x-edge-active" : "",
            selectedId && !active ? "x-edge-faded" : "",
            edge.kind === "branch" ? "x-edge-branch" : "",
          ].join(" "),
        }
      })
  }, [nodes, edges, direction, selectedId, showImplicit, reducedMotion])

  useEffect(() => {
    // A node named in the address is framed by the effect below instead.
    if (!measured || selectedAtFit.current) return
    return afterMeasure(() => flow.fitView({ padding: "28px", duration: reducedMotion ? 0 : 300 }))
  }, [flow, measured, fitKey, reducedMotion])

  useEffect(() => {
    if (!measured || !selectedId || !neighbors) return
    return afterMeasure(() =>
      flow.fitView({
        nodes: [...neighbors].map((id) => ({ id })),
        padding: "72px",
        maxZoom: 1.1,
        duration: reducedMotion ? 0 : 350,
      }),
    )
  }, [flow, measured, selectedId, neighbors, reducedMotion])

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      nodeTypes={NODE_TYPES}
      minZoom={0.25}
      maxZoom={1.8}
      onInit={() => setMeasured(true)}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesFocusable={false}
      onNodeClick={(_event, node) => {
        if (node.type === "stage") onSelect(node.id)
      }}
      onPaneClick={() => onSelect(null)}
    >
      <Background variant={BackgroundVariant.Lines} gap={48} lineWidth={0.5} />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  )
}

export default function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  )
}
