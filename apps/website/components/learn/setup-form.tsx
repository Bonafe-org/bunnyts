"use client"

/**
 * The questions at the top of `/learn`. The answers change the commands and a few sentences
 * in the lessons; nothing is sent anywhere.
 */
import { Check } from "lucide-react"
import { type FormEvent, useId, useState } from "react"
import {
  DEFAULT_PREFERENCES,
  DEPLOY_TARGETS,
  type DeployTarget,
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

  if (prefs.answered && !editing) {
    return (
      <section id="setup" className="l-setup" data-answered aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`} className="sr-only">
          Your setup
        </h2>
        <p>
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
          Lessons are set up for {describePreferences(prefs)}.
        </p>
        <button type="button" className="pg-link" onClick={() => setEditing(true)}>
          Change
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
      problems.project =
        "Use lowercase letters, digits, dots, hyphens or underscores, starting with a letter or digit."
    }
    if (!isPort(port)) problems.port = "Use a whole number from 1024 to 65535."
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
      <h2 id={`${id}-title`}>Set up your lessons</h2>
      <p className="l-note">
        Five questions. The answers change the commands and a few sentences in the lessons. They
        stay in this browser.
      </p>
      <form onSubmit={submit} noValidate>
        <fieldset>
          <legend>Is Bun installed on your machine?</legend>
          <label>
            <input type="radio" name="bun" value="yes" defaultChecked={prefs.hasBun} />
            Yes
          </label>
          <label>
            <input type="radio" name="bun" value="no" defaultChecked={!prefs.hasBun} />
            No, show me how to install it
          </label>
        </fieldset>

        <fieldset>
          <legend>Where will you type commands?</legend>
          {SHELLS.map((shell) => (
            <label key={shell.id}>
              <input
                type="radio"
                name="shell"
                value={shell.id}
                defaultChecked={prefs.shell === shell.id}
              />
              {shell.label}
            </label>
          ))}
        </fieldset>

        <div className="l-field">
          <label htmlFor={`${id}-project`}>What will you call the project?</label>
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
          <label htmlFor={`${id}-port`}>Which port should it listen on?</label>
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
              Bun uses {DEFAULT_PREFERENCES.port} unless you say otherwise.
            </p>
          )}
        </div>

        <div className="l-field">
          <label htmlFor={`${id}-deploy`}>Where will you deploy it?</label>
          <select id={`${id}-deploy`} name="deploy" defaultValue={prefs.deploy}>
            {DEPLOY_TARGETS.map((target) => (
              <option key={target.id} value={target.id}>
                {target.label}
              </option>
            ))}
          </select>
        </div>

        <div className="l-setup-actions">
          <button type="submit" className="l-continue">
            Save and personalize
          </button>
          {editing ? (
            <button type="button" className="pg-link" onClick={() => setEditing(false)}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </section>
  )
}
