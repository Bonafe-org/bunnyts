"use client"

/**
 * The questions at the top of `/learn`. The answers change the commands and a few sentences
 * in the lessons; nothing is sent anywhere.
 */
import { Check } from "lucide-react"
import { type FormEvent, useId, useState } from "react"
import { useUi } from "@/components/i18n/locale-context"
import { fill } from "@/lib/i18n/paths"
import {
  DEFAULT_PREFERENCES,
  DEPLOY_TARGETS,
  type DeployTarget,
  deployLabel,
  describePreferences,
  isPort,
  isProjectName,
  SHELLS,
  type Shell,
} from "@/lib/learn/personalize"
import { savePreferences, usePreferences } from "./preferences"

export function SetupForm() {
  const prefs = usePreferences()
  const [editing, setEditing] = useState(false)
  const [errors, setErrors] = useState<{ project?: string; port?: string }>({})
  const id = useId()
  const text = useUi().copy.learn.setup

  if (prefs.answered && !editing) {
    return (
      <section id="setup" className="l-setup" data-answered aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`} className="sr-only">
          {text.yours}
        </h2>
        <p>
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
          {fill(text.setUpFor, { setup: describePreferences(prefs, text) })}
        </p>
        <button type="button" className="pg-link" onClick={() => setEditing(true)}>
          {text.change}
        </button>
      </section>
    )
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const project = String(form.get("project") ?? "").trim()
    const port = Number(form.get("port"))
    const problems: { project?: string; port?: string } = {}
    if (!isProjectName(project)) {
      problems.project = text.projectError
    }
    if (!isPort(port)) problems.port = text.portError
    setErrors(problems)
    if (problems.project || problems.port) return
    savePreferences({
      answered: true,
      hasBun: form.get("bun") !== "no",
      shell: form.get("shell") as Shell,
      project,
      port,
      deploy: form.get("deploy") as DeployTarget,
    })
    setEditing(false)
  }

  return (
    <section id="setup" className="l-setup" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{text.title}</h2>
      <p className="l-note">{text.note}</p>
      <form onSubmit={submit} noValidate>
        <fieldset>
          <legend>{text.bunQuestion}</legend>
          <label>
            <input type="radio" name="bun" value="yes" defaultChecked={prefs.hasBun} />
            {text.yes}
          </label>
          <label>
            <input type="radio" name="bun" value="no" defaultChecked={!prefs.hasBun} />
            {text.noInstall}
          </label>
        </fieldset>

        <fieldset>
          <legend>{text.shellQuestion}</legend>
          {SHELLS.map((shell) => (
            <label key={shell.id}>
              <input
                type="radio"
                name="shell"
                value={shell.id}
                defaultChecked={prefs.shell === shell.id}
              />
              {text.shells[shell.id]}
            </label>
          ))}
        </fieldset>

        <div className="l-field">
          <label htmlFor={`${id}-project`}>{text.projectQuestion}</label>
          <input
            id={`${id}-project`}
            name="project"
            defaultValue={prefs.project}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            aria-invalid={errors.project ? true : undefined}
            aria-describedby={errors.project ? `${id}-project-error` : undefined}
          />
          {errors.project ? (
            <p id={`${id}-project-error`} className="l-error" role="alert">
              {errors.project}
            </p>
          ) : null}
        </div>

        <div className="l-field">
          <label htmlFor={`${id}-port`}>{text.portQuestion}</label>
          <input
            id={`${id}-port`}
            name="port"
            inputMode="numeric"
            defaultValue={prefs.port}
            autoComplete="off"
            maxLength={5}
            aria-invalid={errors.port ? true : undefined}
            aria-describedby={errors.port ? `${id}-port-error` : `${id}-port-hint`}
          />
          {errors.port ? (
            <p id={`${id}-port-error`} className="l-error" role="alert">
              {errors.port}
            </p>
          ) : (
            <p id={`${id}-port-hint`} className="l-hint">
              {fill(text.portHint, { port: DEFAULT_PREFERENCES.port })}
            </p>
          )}
        </div>

        <div className="l-field">
          <label htmlFor={`${id}-deploy`}>{text.deployQuestion}</label>
          <select id={`${id}-deploy`} name="deploy" defaultValue={prefs.deploy}>
            {DEPLOY_TARGETS.map((target) => (
              <option key={target.id} value={target.id}>
                {deployLabel(target.id, text)}
              </option>
            ))}
          </select>
        </div>

        <div className="l-setup-actions">
          <button type="submit" className="l-continue">
            {text.save}
          </button>
          {editing ? (
            <button type="button" className="pg-link" onClick={() => setEditing(false)}>
              {text.cancel}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  )
}
