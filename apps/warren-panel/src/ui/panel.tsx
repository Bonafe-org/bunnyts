/** The whole panel: a connection form until connected, then the live view. */
import { Button } from "@heroui/react"
import { useState } from "react"
import type { ConnectCopy } from "../copy.ts"
import { type Connection, ConnectForm } from "./connect.tsx"
import { LiveView } from "./live.tsx"

export interface WarrenPanelProps {
  /** Address offered in the form. Defaults to a Warren on this machine. */
  readonly defaultUrl?: string
  /** The words of the connection form, for a host page in another language. Defaults to English. */
  readonly connectCopy?: ConnectCopy
  /** Told when a connection is made or dropped, for a host page that shows something else meanwhile. */
  readonly onConnectionChange?: (connected: boolean) => void
}

export function WarrenPanel({ defaultUrl, connectCopy, onConnectionChange }: WarrenPanelProps) {
  // The connection, and with it the token, lives in this component's memory only.
  const [connection, setConnection] = useState<Connection | null>(null)

  function change(next: Connection | null) {
    setConnection(next)
    onConnectionChange?.(next !== null)
  }

  if (connection === null) {
    return (
      <ConnectForm
        {...(defaultUrl !== undefined && { defaultUrl })}
        {...(connectCopy !== undefined && { copy: connectCopy })}
        onConnect={change}
      />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{connection.project.name}</h2>
          <p className="truncate font-mono text-xs text-muted">
            {connection.project.slug} · {connection.client.baseUrl}
          </p>
        </div>
        <Button variant="secondary" size="sm" className="ml-auto" onPress={() => change(null)}>
          Disconnect
        </Button>
      </header>
      <LiveView
        client={connection.client}
        projectId={connection.project.id}
        repository={connection.project.repository ?? null}
      />
    </div>
  )
}
