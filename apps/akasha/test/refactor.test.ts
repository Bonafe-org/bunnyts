/** From a proposal to the source and back, through the command line as a person would do it. */
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { Akasha, type Proposal } from "../src/index.ts"
import { temporaryProject, type TemporaryProject } from "./helpers.ts"

const SOURCE = `// Names of adults.
export function adultNames(users: { name: string; age: number }[]): string[] {
  return users.filter((user) => user.age >= 18).map((user) => user.name) // in order
}
`
const QUICK = { cases: 40, benchmark: false } as const

/** A project with one proposal that nobody has decided on. */
async function proposed(
  source = SOURCE,
): Promise<{ project: TemporaryProject; akasha: Akasha; proposal: Proposal } & AsyncDisposable> {
  const project = await temporaryProject({ "a.ts": source })
  const akasha = new Akasha(project.root)
  const record = await akasha.experiment({ file: "a.ts", ...QUICK })
  const proposal = akasha.propose(record.id, record.candidates[1]!.id)
  return {
    project,
    akasha,
    proposal,
    async [Symbol.asyncDispose]() {
      akasha[Symbol.dispose]()
      await project[Symbol.asyncDispose]()
    },
  }
}

describe("a proposal", () => {
  test("changes the source only once approved, once, and can be undone", async () => {
    await using made = await proposed()
    const { project, akasha, proposal } = made
    expect(proposal).toMatchObject({ state: "validated", file: "a.ts" })
    expect(proposal.diff).toContain("-  return users.filter")
    await expect(akasha.apply(proposal.id)).rejects.toThrow("approve it first")
    expect(await project.read("a.ts")).toBe(SOURCE)

    expect(akasha.approve(proposal.id).state).toBe("approved")
    expect(await project.read("a.ts")).toBe(SOURCE)
    expect(await akasha.apply(proposal.id)).toMatchObject({ changed: true })
    const applied = await project.read("a.ts")
    expect(applied).toContain("for (const item of users)")
    expect(applied).toStartWith("// Names of adults.\n")
    expect(applied).toContain("// in order")

    // Again changes nothing, and neither does proposing or approving again.
    expect(await akasha.apply(proposal.id)).toMatchObject({ changed: false })
    expect(akasha.approve(proposal.id).state).toBe("applied")
    expect(akasha.propose(proposal.experimentId, proposal.candidateId).state).toBe("applied")
    expect(await project.read("a.ts")).toBe(applied)

    expect((await akasha.rollback(proposal.id)).state).toBe("rolled-back")
    expect(await project.read("a.ts")).toBe(SOURCE)
    await expect(akasha.apply(proposal.id)).rejects.toThrow("approve it first")
  }, 30_000)

  test("does not overwrite an edit made in the meantime", async () => {
    await using made = await proposed()
    const { project, akasha, proposal } = made
    akasha.approve(proposal.id)
    const edited = `${SOURCE}// edited\n`
    await project.write("a.ts", edited)
    await expect(akasha.apply(proposal.id)).rejects.toThrow("has changed since")
    expect(await project.read("a.ts")).toBe(edited)

    await project.write("a.ts", SOURCE)
    await akasha.apply(proposal.id)
    const later = `${await project.read("a.ts")}// edited\n`
    await project.write("a.ts", later)
    await expect(akasha.rollback(proposal.id)).rejects.toThrow("was edited after")
    expect(await project.read("a.ts")).toBe(later)
  }, 30_000)

  test("is put back when the tests fail, and stays approved", async () => {
    await using made = await proposed()
    const { project, akasha, proposal } = made
    akasha.approve(proposal.id)
    const failing = [process.execPath, "-e", "console.log('no'); process.exit(1)"]
    const failed = await akasha.apply(proposal.id, { testCommand: failing })
    expect(failed).toMatchObject({ changed: false, test: { passed: false, output: "no\n" } })
    expect(await project.read("a.ts")).toBe(SOURCE)
    expect(akasha.proposal(proposal.id).state).toBe("approved")
    const missing = await akasha.apply(proposal.id, { testCommand: ["no-such-program-here"] })
    expect(missing.test!.passed).toBe(false)
    expect(await project.read("a.ts")).toBe(SOURCE)
    const passing = [process.execPath, "-e", "0"]
    expect(await akasha.apply(proposal.id, { testCommand: passing })).toMatchObject({
      changed: true,
    })
  }, 30_000)

  test("keeps the file's line endings and byte order mark", async () => {
    const windows = `\uFEFF${SOURCE.replaceAll("\n", "\r\n")}`
    await using made = await proposed(windows)
    const { project, akasha, proposal } = made
    akasha.approve(proposal.id)
    await akasha.apply(proposal.id)
    const raw = await Bun.file(join(project.root, "a.ts")).bytes()
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(raw)
    expect(text).toStartWith("\uFEFF// Names")
    expect(text).toContain("for (const")
    expect(text.replaceAll("\r\n", "")).not.toContain("\n")
    await akasha.rollback(proposal.id)
    const back = await Bun.file(join(project.root, "a.ts")).bytes()
    expect(back).toEqual(new TextEncoder().encode(windows))
  }, 30_000)

  test("is refused for a candidate that was refuted or never existed", async () => {
    await using project = await temporaryProject({
      "a.ts": "export const f = (x: number): number => x\n",
      "b.ts": "export const f = (x: number): number => x + 1",
    })
    using akasha = new Akasha(project.root)
    const record = await akasha.experiment({ file: "a.ts", ...QUICK, hypotheses: ["b.ts"] })
    expect(() => akasha.propose(record.id, record.candidates[1]!.id)).toThrow("is refuted")
    expect(() => akasha.propose(record.id, record.candidates[0]!.id)).toThrow("no candidate")
    expect(() => akasha.propose(record.id)).toThrow("nothing to propose")
  }, 30_000)
})

describe("the command line", () => {
  const CLI = join(import.meta.dir, "..", "bin", "akasha.ts")
  const akasha = async (root: string, ...args: string[]) => {
    const child = Bun.spawn([process.execPath, CLI, ...args, "--root", root], {
      stdout: "pipe",
      stderr: "pipe",
    })
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { out, err, code }
  }

  test("goes from analysis to an applied change and back", async () => {
    await using project = await temporaryProject({ "a.ts": SOURCE })
    const json = async (...args: string[]) => {
      const { out, code, err } = await akasha(project.root, ...args, "--json")
      expect({ args, code, err: code === 0 ? "" : err }).toEqual({ args, code: 0, err: "" })
      return JSON.parse(out)
    }
    const analysis = await json("analyze", ".")
    expect(analysis.files[0].opportunities[0].ruleId).toBe("array/fuse-map-filter")
    const experiment = await json("experiment", "a.ts", "--no-bench", "--cases", "40")
    const proposal = await json("propose", experiment.id, "--pick", experiment.candidates[1].id)
    expect((await akasha(project.root, "apply", proposal.id)).code).toBe(1)
    await json("approve", proposal.id)
    expect(await json("apply", proposal.id)).toMatchObject({ changed: true })
    expect(await json("apply", proposal.id)).toMatchObject({ changed: false })
    await json("rollback", proposal.id)
    expect(await project.read("a.ts")).toBe(SOURCE)
    expect((await akasha(project.root, "report", experiment.id)).out).toContain(experiment.id)
    expect((await akasha(project.root, "inspect", "a.ts")).out).toContain("FunctionDeclaration")
  }, 60_000)

  test("optimize ends in a proposal or a reason, and never in a changed file", async () => {
    await using project = await temporaryProject({ "a.ts": SOURCE })
    const { out, code } = await akasha(
      project.root,
      "optimize",
      "a.ts",
      "--blocks",
      "5",
      "--cases",
      "40",
      "--json",
    )
    expect(code).toBe(0)
    const { experiment, proposal } = JSON.parse(out)
    expect(proposal === null).toBe(experiment.recommendation.kind !== "adopt")
    expect(await project.read("a.ts")).toBe(SOURCE)
  }, 60_000)

  test.each([
    [[], 2, ""],
    [["analyse"], 2, "unknown command"],
    [["constructor"], 2, "unknown command"],
    [["analyze"], 2, "needs a path"],
    [["analyze", ".", "b"], 2, "too many"],
    [["rules", "--seed", "1"], 2, "does not take --seed"],
    [["experiment", "a.ts", "--seed", "-1"], 2, ""],
    [["experiment", "a.ts", "--cases", "1e3"], 2, "whole number"],
    [["experiment", "a.ts", "--strategy", "guess"], 2, "must be one of"],
    [["analyze", "missing.ts"], 1, "missing.ts"],
    [["analyze", ".."], 1, "outside"],
    [["report", "exp_none"], 1, "no experiment"],
    [["rules"], 0, ""],
  ] as [string[], number, string][])("%p exits with %d", async (args, code, message) => {
    await using project = await temporaryProject({ "a.ts": "export {}" })
    const found = await akasha(project.root, ...args)
    expect(found.code).toBe(code)
    expect(found.err).toContain(message)
    if (code !== 0 && args.length > 0) {
      const answer = await akasha(project.root, ...args, "--json")
      expect(JSON.parse(answer.out).error.message).toContain(message)
    }
  })
})
