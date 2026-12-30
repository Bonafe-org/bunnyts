"use client"

/**
 * The parts of a lesson that follow the reader's setup: commands, the project name, the port
 * and notes that only apply to some readers. Each has a plain-Markdown form in
 * `expandPersonalParts`, which is what the `.md` twin and search read.
 */
import Link from "next/link"
import type { ReactNode } from "react"
import { CodePanel } from "@/components/code-panel"
import { useUi } from "@/components/i18n/locale-context"
import { fill } from "@/lib/i18n/paths"
import {
  commandFor,
  conditionHolds,
  DEPLOY_TARGETS,
  deployLabel,
  describePreferences,
  isCommandId,
} from "@/lib/learn/personalize"
import { usePreferences } from "./preferences"

/** A terminal command written for the reader's shell, project name and port. */
export function LearnCommand({ id }: { readonly id: string }) {
  const prefs = usePreferences()
  if (!isCommandId(id)) return null
  return (
    <div className="my-6">
      <CodePanel
        code={commandFor(id, prefs)}
        filename={prefs.shell === "powershell" ? "PowerShell" : "Terminal"}
      />
    </div>
  )
}

export function LearnProject() {
  return <code>{usePreferences().project}</code>
}

export function LearnPort() {
  return <>{usePreferences().port}</>
}

/** Shown only to readers the condition applies to. `note` is its lead-in in plain Markdown. */
export function LearnWhen({
  is,
  children,
}: {
  readonly is: string
  readonly note?: string
  readonly children: ReactNode
}) {
  return conditionHolds(is, usePreferences()) ? <>{children}</> : null
}

/** Says what the commands on this page were written for, with a way to change it. */
export function LearnSetupNote() {
  const prefs = usePreferences()
  const { copy, href } = useUi()
  const text = copy.learn.setup
  return (
    <p className="l-setup-note">
      <span>
        {fill(prefs.answered ? text.writtenFor : text.assume, {
          setup: describePreferences(prefs, text),
        })}
      </span>
      <Link href={href("/learn#setup")}>{prefs.answered ? text.change : text.setUpLessons}</Link>
    </p>
  )
}

/** Where the deploy lesson sends the reader next: their host's guide, or all of them. */
export function LearnDeployNext() {
  const { deploy } = usePreferences()
  const { copy, href } = useUi()
  const text = copy.learn.setup
  const chosen = DEPLOY_TARGETS.find((target) => target.id === deploy)
  if (chosen?.href) {
    const host = deployLabel(chosen.id, text)
    return (
      <p>
        {fill(text.deployChosenBefore, { host })}{" "}
        <Link href={href(chosen.href)}>{fill(text.deployGuide, { host })}</Link>{" "}
        {fill(text.deployChosenAfter, { host })}
      </p>
    )
  }
  const hosts = DEPLOY_TARGETS.filter((target) => target.href)
  return (
    <p>
      {text.deployEach}{" "}
      {hosts.map((target, index) => (
        <span key={target.id}>
          <Link href={href(target.href ?? "/docs/hosting")}>{deployLabel(target.id, text)}</Link>
          {index < hosts.length - 1 ? ", " : "."}
        </span>
      ))}
    </p>
  )
}
