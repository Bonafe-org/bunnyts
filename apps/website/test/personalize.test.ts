// The Learning Center's setup questions: what is accepted, what each answer changes, and
// what readers that are not a browser get instead.
import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { getContentEntries } from "../lib/content"
import { readLessonText } from "../lib/learn"
import { FLAT_LESSONS, findLesson } from "../lib/learn/curriculum"
import { readLessonMarkdown } from "../lib/learn/markdown"
import {
  COMMAND_IDS,
  commandFor,
  conditionHolds,
  DEFAULT_PREFERENCES,
  DEPLOY_TARGETS,
  describePreferences,
  expandPersonalParts,
  isPort,
  isProjectName,
  type Preferences,
  parsePreferences,
  personalizeText,
} from "../lib/learn/personalize"

const SITE = join(import.meta.dir, "..")
const windows: Preferences = {
  answered: true,
  hasBun: false,
  shell: "powershell",
  project: "shop-api",
  port: 4000,
  deploy: "fly",
}

describe("stored answers", () => {
  test("nothing stored, or nonsense, gives the defaults", () => {
    for (const raw of [null, "", "not json", "[]", "null", "42", '"x"']) {
      expect(parsePreferences(raw)).toEqual(DEFAULT_PREFERENCES)
    }
  })

  test("a full set of answers round-trips", () => {
    expect(parsePreferences(JSON.stringify(windows))).toEqual(windows)
  })

  test("each bad field falls back on its own", () => {
    const stored = {
      answered: "yes",
      hasBun: 0,
      shell: "fish",
      project: "x; rm -rf ~",
      port: "4000",
      deploy: "moon",
    }
    expect(parsePreferences(JSON.stringify(stored))).toEqual({
      ...DEFAULT_PREFERENCES,
      // Only an explicit `false` means Bun is missing.
      hasBun: true,
    })
    expect(parsePreferences(JSON.stringify({ ...stored, port: 8080 })).port).toBe(8080)
  })
})

describe("what a reader may type", () => {
  test("a project name is a plain folder name", () => {
    for (const name of ["my-api", "shop_api", "api2", "a", "v1.2", "9lives"]) {
      expect(isProjectName(name)).toBe(true)
    }
  })

  test("a name a shell would interpret is refused", () => {
    for (const name of [
      "",
      " ",
      "My-Api",
      "my api",
      "-rf",
      ".",
      "..",
      "../up",
      "a/b",
      "a\\b",
      "a;b",
      "a&&b",
      "a|b",
      "$(whoami)",
      "`id`",
      "a\nb",
      'a"b',
      "a'b",
      "a>b",
      "trailing.",
      "x".repeat(41),
      42,
      null,
    ]) {
      expect(isProjectName(name)).toBe(false)
    }
  })

  test("a port is a whole number a program may listen on", () => {
    for (const port of [1024, 3000, 8080, 65535]) expect(isPort(port)).toBe(true)
    for (const port of [0, 80, 1023, 65536, 3000.5, Number.NaN, "3000", null]) {
      expect(isPort(port)).toBe(false)
    }
  })
})

describe("commands", () => {
  test("the defaults give the commands the lessons were written with", () => {
    expect(commandFor("create", DEFAULT_PREFERENCES)).toBe(
      "bun create bunnyts my-api --template minimal",
    )
    expect(commandFor("dev", DEFAULT_PREFERENCES)).toBe("cd my-api\nbun run dev")
    expect(commandFor("call-health", DEFAULT_PREFERENCES)).toBe("curl http://localhost:3000/health")
    expect(commandFor("run-build", DEFAULT_PREFERENCES)).toBe("bun run dist/app.js")
    expect(commandFor("install-bun", DEFAULT_PREFERENCES)).toBe(
      "curl -fsSL https://bun.sh/install | bash",
    )
  })

  test("PowerShell, a project name and a port change them", () => {
    expect(commandFor("create", windows)).toBe("bun create bunnyts shop-api --template minimal")
    expect(commandFor("dev", windows)).toBe('cd shop-api\n$env:PORT = "4000"\nbun run dev')
    expect(commandFor("call-health", windows)).toBe("curl.exe http://localhost:4000/health")
    expect(commandFor("run-build", windows)).toBe('$env:PORT = "4000"\nbun run dist/app.js')
    expect(commandFor("install-bun", windows)).toBe('powershell -c "irm bun.sh/install.ps1 | iex"')
    expect(commandFor("dev", { ...windows, shell: "bash" })).toBe(
      "cd shop-api\nPORT=4000 bun run dev",
    )
  })

  test("every command has a form for every shell", () => {
    for (const id of COMMAND_IDS) {
      expect(commandFor(id, DEFAULT_PREFERENCES).length).toBeGreaterThan(0)
      expect(commandFor(id, windows).length).toBeGreaterThan(0)
    }
  })
})

describe("text", () => {
  test("checkpoints follow the answers", () => {
    const setup = findLesson("start", "setup")!
    const rewritten = setup.checkpoints!.map((item) => personalizeText(item, windows))
    expect(rewritten[0]).toBe(
      "`bun create bunnyts shop-api --template minimal` finished and made a `shop-api` folder",
    )
    expect(rewritten[2]).toBe('`curl.exe http://localhost:4000/health` answered `{"ok":true}`')
    // With the defaults nothing changes.
    expect(setup.checkpoints!.map((item) => personalizeText(item, DEFAULT_PREFERENCES))).toEqual([
      ...setup.checkpoints!,
    ])
  })

  test("the summary line names the shell, project, port and host", () => {
    expect(describePreferences(windows)).toBe(
      "Windows (PowerShell) · project shop-api · port 4000 · deploying to Fly.io",
    )
    expect(describePreferences(DEFAULT_PREFERENCES)).toBe(
      "macOS or Linux · project my-api · port 3000",
    )
  })

  test("conditions", () => {
    expect(conditionHolds("bun-missing", windows)).toBe(true)
    expect(conditionHolds("bun-missing", DEFAULT_PREFERENCES)).toBe(false)
    expect(conditionHolds("custom-port", windows)).toBe(true)
    expect(conditionHolds("powershell", DEFAULT_PREFERENCES)).toBe(false)
    expect(conditionHolds("anything-else", windows)).toBe(false)
  })
})

describe("lessons without a browser", () => {
  test("every personal component a lesson uses is one the page knows", async () => {
    const ids = new Set<string>(COMMAND_IDS)
    for (const lesson of FLAT_LESSONS) {
      const source = await readFile(
        join(SITE, "content", "learn", lesson.track.id, `${lesson.id}.mdx`),
        "utf8",
      )
      for (const [, id] of source.matchAll(/<LearnCommand\s+id="([^"]+)"/g)) {
        expect(`${lesson.id}: ${id} ${ids.has(id!)}`).toBe(`${lesson.id}: ${id} true`)
      }
      for (const [, condition] of source.matchAll(/<LearnWhen\s+is="([^"]+)"/g)) {
        expect(["bun-missing", "custom-port", "powershell"]).toContain(condition!)
      }
      // Nothing personal is left for a reader that cannot run the components.
      expect(await readLessonText(lesson)).not.toMatch(/<\/?Learn[A-Z]/)
    }
  })

  test("the Markdown twin shows the default command, then the PowerShell one", async () => {
    const markdown = (await readLessonMarkdown("start", "setup"))!
    expect(markdown).toContain("```bash\nbun create bunnyts my-api --template minimal\n```")
    expect(markdown).toContain("```bash\ncurl http://localhost:3000/health\n```")
    expect(markdown).toContain(
      "In PowerShell on Windows:\n\n```powershell\ncurl.exe http://localhost:3000/health\n```",
    )
    expect(markdown).toContain("If Bun is not installed yet, install it first:")
    expect(markdown).toContain("curl -fsSL https://bun.sh/install | bash")
    expect(markdown).toContain("The command makes a `my-api` folder")
    expect(markdown).not.toMatch(/<\/?Learn[A-Z]/)

    const deploy = (await readLessonMarkdown("ship", "deploy"))!
    expect(deploy).toContain("so port 3000 is free")
    for (const target of DEPLOY_TARGETS) {
      if (target.href) expect(deploy).toContain(`[${target.label}](`)
    }
  })

  test("search still finds the commands", async () => {
    const setup = (await getContentEntries()).find((entry) => entry.href === "/learn/start/setup")!
    const text = [setup.intro, ...setup.sections.map((section) => section.text)].join(" ")
    expect(text).toContain("bun create bunnyts my-api")
    expect(text).toContain("curl http://localhost:3000/health")
  })

  test("a component with an unknown id is left as written, so the mistake shows", () => {
    expect(expandPersonalParts('<LearnCommand id="nope" />')).toBe('<LearnCommand id="nope" />')
  })
})
