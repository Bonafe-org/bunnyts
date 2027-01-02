/** Who did something: a member's picture and name, and what they did in the project. */
import { Avatar, Chip, Link, Modal } from "@heroui/react"
import type { ViewState } from "bunny-warren-watch/state"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Member, PanelClient } from "../client.ts"
import { contributionsOf } from "../contributions.ts"
import { avatarUrl, commitsUrl, profileUrl } from "../github.ts"
import { clock, shortId, TONE_CLASS } from "./format.ts"

const REFRESH_AFTER_MS = 10_000

/**
 * The project's members by actor id. Read once, and again when someone appears that
 * the list does not know, at most every ten seconds.
 */
export function useMembers(
  client: PanelClient,
  projectId: string,
  seen: readonly string[],
): ReadonlyMap<string, Member> {
  const [members, setMembers] = useState<ReadonlyMap<string, Member>>(new Map())
  const [round, setRound] = useState(0)
  const readAt = useRef(0)

  useEffect(() => {
    const abort = new AbortController()
    readAt.current = Date.now()
    client.members(projectId, abort.signal).then(
      (list) => setMembers(new Map(list.map((m) => [m.actorId, m]))),
      // Without the list the panel still works: it shows short ids instead of names.
      () => {},
    )
    return () => abort.abort()
  }, [client, projectId, round])

  const unknown = seen.some((id) => !members.has(id))
  useEffect(() => {
    if (!unknown) return
    const wait = Math.max(0, readAt.current + REFRESH_AFTER_MS - Date.now())
    const timer = setTimeout(() => setRound((n) => n + 1), wait)
    return () => clearTimeout(timer)
  }, [unknown, members])

  return members
}

export function displayName(member: Member | undefined, actorId: string | null): string {
  if (member?.github != null) return `@${member.github.login}`
  return member?.name ?? `actor ${shortId(actorId)}`
}

/** The account's picture from GitHub, or initials when there is none. */
export function ActorAvatar({
  member,
  size = "sm",
}: {
  readonly member: Member | undefined
  readonly size?: "sm" | "md" | "lg"
}) {
  const src = avatarUrl(member?.github ?? null, size === "lg" ? 128 : 64)
  const name = member?.github?.login ?? member?.name ?? "?"
  return (
    <Avatar size={size}>
      {src !== null && (
        <Avatar.Image src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
      )}
      <Avatar.Fallback>{name.slice(0, 2).toUpperCase()}</Avatar.Fallback>
    </Avatar>
  )
}

function Count({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <div className="flex flex-col rounded-xl bg-surface-secondary px-3 py-2">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  )
}

/** One member's part in this project, with a way to their commits on GitHub. */
export function ContributorDialog({
  actorId,
  member,
  view,
  repository,
  onClose,
}: {
  readonly actorId: string
  readonly member: Member | undefined
  readonly view: ViewState
  readonly repository: string | null
  readonly onClose: () => void
}) {
  const done = useMemo(() => contributionsOf(view, actorId), [view, actorId])
  const account = member?.github ?? null
  const profile = profileUrl(account)
  const commits = commitsUrl(repository, account)
  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-label={`Contributions of ${displayName(member, actorId)}`}>
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex items-center gap-3">
              <ActorAvatar member={member} size="lg" />
              <div className="min-w-0">
                <Modal.Heading className="truncate">{displayName(member, actorId)}</Modal.Heading>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span className="truncate">{member?.name ?? shortId(actorId)}</span>
                  {member !== undefined && (
                    <>
                      <Chip size="sm">{member.kind}</Chip>
                      <Chip size="sm">{member.role}</Chip>
                    </>
                  )}
                </p>
              </div>
            </div>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-5">
            {account === null ? (
              <p className="text-sm text-muted">
                No GitHub account is linked to this actor, so there is no picture and no link to
                commits.
              </p>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {commits !== null && (
                  <Link
                    href={commits}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    Commits in {repository} on GitHub
                  </Link>
                )}
                {profile !== null && (
                  <Link
                    href={profile}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    GitHub profile
                  </Link>
                )}
                {commits === null && (
                  <span className="text-muted">
                    This project names no repository, so there are no commits to link to.
                  </span>
                )}
              </div>
            )}

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">In this project</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <Count label="tasks created" value={done.tasksCreated} />
                <Count label="approved" value={done.approved} />
                <Count label="rejected" value={done.rejected} />
                <Count label="cancellations" value={done.cancellations} />
                <Count label="messages" value={done.messages} />
              </div>
              <p className="text-xs text-muted">
                Counted from the {done.events} events of theirs this page still holds. Older ones
                are not included.
              </p>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Latest</h3>
              {done.recent.length === 0 ? (
                <p className="text-sm text-muted">Nothing yet.</p>
              ) : (
                <ol className="flex flex-col gap-1">
                  {done.recent.map((line) => (
                    <li key={line.seq} className="flex items-baseline gap-2 text-sm">
                      <span className="shrink-0 font-mono text-xs text-muted">
                        {clock(line.time)}
                      </span>
                      <span className={`min-w-0 flex-1 ${TONE_CLASS[line.tone]}`}>{line.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
