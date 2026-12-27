/** One contract, two transports. A frame is { kind, seq, body }. */
export interface Frame {
  kind: string
  seq: number
  body: Uint8Array
}

export interface Link {
  /** Resolves when the frame is handed to the transport, honouring its backpressure. */
  send(frame: Frame): Promise<void>
  close(): void
  /** Resolves when the link ends, for any reason. */
  readonly closed: Promise<void>
}

export type OnFrame = (frame: Frame, link: Link) => void | Promise<void>

export interface Transport {
  readonly name: string
  serve(port: number, onFrame: OnFrame): Promise<{ stop(): Promise<void> }>
  connect(port: number, onFrame: OnFrame): Promise<Link>
}

export const EMPTY = new Uint8Array(0)
