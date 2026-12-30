#!/usr/bin/env bun
/**
 * GATE: the Expo example works with `@bunnyts/client` as an app outside this repository would
 * get it, and, with a flag, on a device.
 *
 *   bun run tools/integration-expo.ts              types, and the self-test on Bun
 *   bun run tools/integration-expo.ts --android    also on a running Android emulator or device
 *   bun run tools/integration-expo.ts --ios        also on an iOS simulator (macOS)
 *
 * Copies the app to a short path, installs the packed client and the app's dependencies with
 * `bun install`, type-checks it, and runs its self-test against the example API in this process. On a
 * device, the app is built in release mode with the self-test on, started, and its report
 * awaited.
 *
 * `--android` needs JAVA_HOME (JDK 17), ANDROID_HOME, and a device in `adb devices`.
 */

import { strict as assert } from "node:assert"
import { cp, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import { buildApp } from "../apps/examples/expo-api/src/app.ts"
import { buildClient } from "./build-client.ts"
import { step } from "./integration.ts"

const ROOT = resolve(import.meta.dir, "..")
const SOURCE = join(ROOT, "apps/examples/expo")
const ANDROID = process.argv.includes("--android")
const IOS = process.argv.includes("--ios")
const APP_ID = "org.bonafe.bunnyts.expo"
const PORT = Number(process.env.BUNNY_EXPO_PORT ?? 38517)
/** The example API's only account. A fixture, not a secret. */
const PASSWORD = "correct horse battery staple"
const REPORT_TIMEOUT_MS = Number(process.env.BUNNY_EXPO_TIMEOUT_MS ?? 240_000)

interface Report {
  readonly platform: string
  readonly results: readonly {
    readonly name: string
    readonly ok: boolean
    readonly detail: string
  }[]
}

/** `bun run` puts a `node` that is Bun first on PATH. Expo's CLI, Metro, and Gradle need the real one. */
const PATH = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((dir) => !/bun-node/.test(dir))
  .join(delimiter)

function tool(name: string): string {
  const path = Bun.which(name, { PATH })
  assert(path, `${name} is not on PATH`)
  return path
}

async function run(
  command: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = {},
): Promise<string> {
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...process.env, PATH, ...env },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) {
    throw new Error(
      `${command.join(" ")} exited with ${code}\n${stdout.slice(-6000)}\n${stderr.slice(-6000)}`,
    )
  }
  return stdout
}

function printReport(report: Report): void {
  for (const result of report.results) {
    console.log(`    ${result.ok ? "ok  " : "FAIL"} ${result.name}: ${result.detail}`)
  }
}

const BUN_SELFTEST = `
import { runSelfTest } from "./src/selftest.ts"
const values = new Map()
const results = await runSelfTest({
  baseUrl: process.argv[2],
  storage: {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    remove: async (key) => void values.delete(key),
  },
  fetch,
  file: (name, text) => new File([text], name, { type: "text/plain" }),
  email: "ada@example.com",
  password: process.argv[3],
})
console.log(JSON.stringify({ platform: "bun", results }))
`

let reported: ((report: Report) => void) | undefined
const api = buildApp({ onReport: (report) => reported?.(report as Report) })
// All interfaces: an emulator reaches this machine at 10.0.2.2, not at localhost.
const { websocket } = api
if (!websocket) throw new Error("the example API has no WebSocket route")
const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  idleTimeout: 30,
  fetch: api.fetch,
  websocket,
})

/** Resolves with the device's report, or fails after the timeout. */
function nextReport(): Promise<Report> {
  return new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error(`no self-test report within ${REPORT_TIMEOUT_MS} ms`)),
      REPORT_TIMEOUT_MS,
    )
    reported = (report) => {
      clearTimeout(timer)
      done(report)
    }
  })
}

function assertPassed(report: Report, platform: string): void {
  printReport(report)
  assert(report.platform.startsWith(platform), `the report came from "${report.platform}"`)
  assert.equal(report.results.length, 13, "the self-test has 13 checks")
  assert.deepEqual(
    report.results.filter((result) => !result.ok),
    [],
  )
}

/** The first iPhone simulator this Mac has. */
async function firstIphone(): Promise<string> {
  const listed = JSON.parse(
    await run(["xcrun", "simctl", "list", "devices", "available", "--json"], ROOT),
  ) as { devices: Record<string, { name: string; udid: string }[]> }
  const phone = Object.values(listed.devices)
    .flat()
    .find((device) => device.name.startsWith("iPhone"))
  assert(phone, "no iPhone simulator is available")
  return phone.udid
}

// Native builds fail on long paths on Windows, so the copy goes somewhere short.
const work = process.env.BUNNY_EXPO_WORK ?? (await mkdtemp(join(tmpdir(), "bx-")))
const app = join(work, "app")

try {
  await step("copy the app and pack the client into it", async () => {
    await rm(app, { recursive: true, force: true })
    const skip = new Set(["node_modules", "android", "ios", "vendor", ".expo"])
    await cp(SOURCE, app, {
      recursive: true,
      filter: (path) => !skip.has(path.slice(SOURCE.length + 1).split(/[\\/]/)[0] ?? ""),
    })
    const built = join(work, "client")
    await rm(built, { recursive: true, force: true })
    await buildClient(built)
    const packs = join(work, "packs")
    await rm(packs, { recursive: true, force: true })
    await run([process.execPath, "pm", "pack", "--destination", packs], built)
    const packed = (await readdir(packs)).find((name) => name.endsWith(".tgz"))
    assert(packed, "no tarball was written")
    await cp(join(packs, packed), join(app, "vendor/bunnyts-client.tgz"))
  })

  await step("install the app's dependencies with bun", async () => {
    await run([process.execPath, "install"], app)
  })

  await step("the app's types check", async () => {
    await run([process.execPath, "x", "tsc", "--noEmit"], app)
  })

  await step("the self-test passes on Bun, with the packed client", async () => {
    await Bun.write(join(app, "bun-selftest.ts"), BUN_SELFTEST)
    const output = await run(
      [process.execPath, "bun-selftest.ts", `http://127.0.0.1:${PORT}`, PASSWORD],
      app,
    )
    assertPassed(JSON.parse(output.trim().split("\n").at(-1)!) as Report, "bun")
  })

  const selfTestEnv = {
    EXPO_PUBLIC_SELFTEST: "1",
    EXPO_PUBLIC_SELFTEST_PASSWORD: PASSWORD,
    BUNNY_ALLOW_HTTP: "1",
    NODE_ENV: "production",
    CI: "1",
  }

  if (ANDROID) {
    const adb = tool("adb")
    const env = { ...selfTestEnv, EXPO_PUBLIC_API_URL: `http://10.0.2.2:${PORT}` }
    await step("a device is connected", async () => {
      const devices = (await run([adb, "devices"], app))
        .split("\n")
        .filter((line) => /\tdevice$/.test(line.trim()))
      assert(devices.length > 0, "no device in `adb devices`. Start an emulator first.")
      // A device on USB or Wi-Fi reaches this machine through a reverse port, at its own localhost.
      await run([adb, "reverse", `tcp:${PORT}`, `tcp:${PORT}`], app).catch(() => {})
    })
    await step("generate the Android project", async () => {
      await run(
        [process.execPath, "x", "expo", "prebuild", "--platform", "android", "--no-install"],
        app,
        env,
      )
    })
    await step("build the release app", async () => {
      const gradlew = join(app, "android", process.platform === "win32" ? "gradlew.bat" : "gradlew")
      await run(
        [
          gradlew,
          "assembleRelease",
          "--no-daemon",
          "--console=plain",
          // One ABI, the emulator's, and not all four.
          `-PreactNativeArchitectures=${process.env.BUNNY_EXPO_ABI ?? "x86_64"}`,
        ],
        join(app, "android"),
        env,
      )
    })
    await step("the self-test passes on Android", async () => {
      const apk = join(app, "android/app/build/outputs/apk/release/app-release.apk")
      const report = nextReport()
      // An earlier install's Keystore entries would make "signed out" untrue at the start.
      await run([adb, "uninstall", APP_ID], app).catch(() => {})
      await run([adb, "install", "-r", apk], app)
      await run([adb, "shell", "am", "start", "-n", `${APP_ID}/.MainActivity`], app)
      try {
        assertPassed(await report, "android")
      } catch (error) {
        console.log(
          (
            await run([adb, "logcat", "-d", "-t", "300", "*:E", "ReactNativeJS:V"], app).catch(
              String,
            )
          ).slice(-8000),
        )
        throw error
      }
    })
  }

  if (IOS) {
    assert.equal(process.platform, "darwin", "--ios needs macOS")
    const env = { ...selfTestEnv, EXPO_PUBLIC_API_URL: `http://localhost:${PORT}` }
    await step("generate the iOS project", async () => {
      await run([process.execPath, "x", "expo", "prebuild", "--platform", "ios"], app, env)
    })
    let built = ""
    await step("build the release app for the simulator", async () => {
      const workspace = (await readdir(join(app, "ios"))).find((name) =>
        name.endsWith(".xcworkspace"),
      )
      assert(workspace, "no Xcode workspace was generated")
      await run(
        [
          "xcodebuild",
          "-workspace",
          workspace,
          "-scheme",
          workspace.replace(".xcworkspace", ""),
          "-configuration",
          "Release",
          "-sdk",
          "iphonesimulator",
          "-derivedDataPath",
          "build",
          // Signed to run locally, the default. Unsigned, the app has no Keychain entitlement
          // and every `expo-secure-store` call fails.
        ],
        join(app, "ios"),
        env,
      )
      const products = join(app, "ios/build/Build/Products/Release-iphonesimulator")
      const bundle = (await readdir(products)).find((name) => name.endsWith(".app"))
      assert(bundle, "no .app was built")
      built = join(products, bundle)
    })
    await step("the self-test passes on iOS", async () => {
      const device = process.env.BUNNY_EXPO_SIMULATOR ?? (await firstIphone())
      // Boots it if needed, and returns once it has finished booting.
      await run(["xcrun", "simctl", "bootstatus", device, "-b"], app)
      await run(["xcrun", "simctl", "uninstall", device, APP_ID], app).catch(() => {})
      await run(["xcrun", "simctl", "install", device, built], app)
      const report = nextReport()
      await run(["xcrun", "simctl", "launch", device, APP_ID], app)
      try {
        assertPassed(await report, "ios")
      } catch (error) {
        console.log(
          (
            await run(
              [
                "xcrun",
                "simctl",
                "spawn",
                device,
                "log",
                "show",
                "--last",
                "6m",
                "--style",
                "compact",
                "--predicate",
                `subsystem == "${APP_ID}" OR senderImagePath CONTAINS ".app/" OR eventMessage CONTAINS "${APP_ID}"`,
              ],
              app,
            ).catch(String)
          ).slice(-12_000),
        )
        throw error
      }
    })
  }
} finally {
  await server.stop(true)
  if (!process.env.BUNNY_EXPO_WORK) await rm(work, { recursive: true, force: true }).catch(() => {})
}
