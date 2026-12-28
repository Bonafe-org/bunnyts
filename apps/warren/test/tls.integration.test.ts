/**
 * Encrypted, verified connections to PostgreSQL and NATS, against real servers started
 * with a throwaway certificate. Needs docker and openssl; runs when WARREN_TEST_DOCKER=1.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SQL } from "bun"
import { openDatabase } from "../src/db/connect.ts"
import { openBroker } from "../src/events/broker.ts"
import { Redacted } from "../src/redacted.ts"

const enabled =
  process.env["WARREN_TEST_DOCKER"] === "1" &&
  Bun.which("docker") !== null &&
  Bun.which("openssl") !== null
if (!enabled) console.warn("TLS integration tests skipped: set WARREN_TEST_DOCKER=1")

function run(cmd: string[]): string {
  const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" })
  if (r.exitCode !== 0) throw new Error(`${cmd[0]} ${cmd[1]} failed: ${r.stderr.toString()}`)
  return r.stdout.toString().trim()
}

async function eventually<T>(fn: () => Promise<T>, ms = 60_000): Promise<T> {
  const deadline = Date.now() + ms
  for (;;) {
    try {
      return await fn()
    } catch (err) {
      if (Date.now() > deadline) throw err
      await Bun.sleep(500)
    }
  }
}

const within = <T>(p: Promise<T>, ms: number): Promise<T | "timeout"> =>
  Promise.race([p, Bun.sleep(ms).then(() => "timeout" as const)])

describe.skipIf(!enabled)("TLS to PostgreSQL and NATS", () => {
  const dir = enabled ? mkdtempSync(join(tmpdir(), "warren-tls-")) : ""
  const password = Bun.randomUUIDv7().replaceAll("-", "")
  const containers: string[] = []
  let pgPort = 0
  let natsPort = 0
  const ca = join(dir, "ca.pem")
  const otherCa = join(dir, "other-ca.pem")

  function authority(name: string): void {
    run([
      "openssl",
      "req",
      "-x509",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-days",
      "1",
      "-subj",
      `/CN=${name}`,
      "-keyout",
      join(dir, `${name}.key`),
      "-out",
      join(dir, `${name}.pem`),
    ])
  }

  function port(container: string, internal: number): number {
    const out = run(["docker", "port", container, `${internal}/tcp`])
    return Number(out.split("\n")[0]!.split(":").at(-1))
  }

  beforeAll(async () => {
    authority("ca")
    authority("other-ca")
    writeFileSync(join(dir, "san.cnf"), "subjectAltName=DNS:localhost\n")
    run([
      "openssl",
      "req",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-subj",
      "/CN=localhost",
      "-keyout",
      join(dir, "server.key"),
      "-out",
      join(dir, "server.csr"),
    ])
    run([
      "openssl",
      "x509",
      "-req",
      "-in",
      join(dir, "server.csr"),
      "-CA",
      ca,
      "-CAkey",
      join(dir, "ca.key"),
      "-CAcreateserial",
      "-days",
      "1",
      "-extfile",
      join(dir, "san.cnf"),
      "-out",
      join(dir, "server.pem"),
    ])

    const nats = run([
      "docker",
      "run",
      "-d",
      "--rm",
      "-p",
      "127.0.0.1::4222",
      "-v",
      `${dir}:/certs:ro`,
      "nats:2.15.4-alpine",
      "--jetstream",
      "--user=warren",
      `--pass=${password}`,
      "--tls",
      "--tlscert=/certs/server.pem",
      "--tlskey=/certs/server.key",
    ])
    containers.push(nats)
    // PostgreSQL insists on a private key it owns, so the files are copied inside.
    const pg = run([
      "docker",
      "run",
      "-d",
      "--rm",
      "-p",
      "127.0.0.1::5432",
      "-v",
      `${dir}:/certs:ro`,
      "-e",
      `POSTGRES_PASSWORD=${password}`,
      "-e",
      "POSTGRES_USER=warren",
      "--entrypoint",
      "sh",
      "postgres:17.12-alpine",
      "-c",
      "cp /certs/server.pem /certs/server.key /tmp/ && chown postgres /tmp/server.pem /tmp/server.key" +
        " && chmod 600 /tmp/server.key && exec docker-entrypoint.sh postgres" +
        " -c ssl=on -c ssl_cert_file=/tmp/server.pem -c ssl_key_file=/tmp/server.key",
    ])
    containers.push(pg)
    natsPort = port(nats, 4222)
    pgPort = port(pg, 5432)
  }, 180_000)

  afterAll(() => {
    for (const c of containers) Bun.spawnSync(["docker", "rm", "-f", c])
    if (dir !== "") rmSync(dir, { recursive: true, force: true })
  })

  const dbUrl = () => Redacted.make(`postgres://warren:${password}@localhost:${pgPort}/warren`)

  test("PostgreSQL: with the CA, the session is encrypted", async () => {
    const sql = await eventually(async () => {
      const s = openDatabase({ databaseUrl: dbUrl(), databaseCaFile: ca })
      try {
        await s`SELECT 1`
        return s
      } catch (err) {
        await s.close().catch(() => {})
        throw err
      }
    })
    try {
      const rows = (await sql`
        SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid()`) as {
        ssl: boolean
        version: string
      }[]
      expect(rows[0]!.ssl).toBe(true)
      expect(rows[0]!.version).toMatch(/^TLSv1\.[23]$/)
    } finally {
      await sql.close()
    }
  }, 120_000)

  test("PostgreSQL: a server signed by another authority is refused", async () => {
    const sql = openDatabase({ databaseUrl: dbUrl(), databaseCaFile: otherCa })
    try {
      const outcome = await within(
        sql`SELECT 1`.then(
          () => "connected",
          () => "refused",
        ),
        15_000,
      )
      expect(outcome).toBe("refused")
    } finally {
      await sql.close().catch(() => {})
    }
  }, 30_000)

  test("PostgreSQL: a certificate for another name is refused", async () => {
    // Same server and port, reached by a name the certificate does not carry.
    const url = Redacted.make(`postgres://warren:${password}@127.0.0.1:${pgPort}/warren`)
    const sql = openDatabase({ databaseUrl: url, databaseCaFile: ca })
    try {
      const outcome = await within(
        sql`SELECT 1`.then(
          () => "connected",
          () => "refused",
        ),
        15_000,
      )
      expect(outcome).toBe("refused")
    } finally {
      await sql.close().catch(() => {})
    }
  }, 30_000)

  test("PostgreSQL: without the setting, the same server is used unencrypted", async () => {
    // Why the configuration refuses a remote database without verification.
    const sql = new SQL(`postgres://warren:${password}@localhost:${pgPort}/warren`)
    try {
      const rows = (await sql`SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()`) as {
        ssl: boolean
      }[]
      expect(rows[0]!.ssl).toBe(false)
    } finally {
      await sql.close()
    }
  }, 30_000)

  const brokerOptions = (tls: { caFile?: string } | undefined) => ({
    url: `nats://localhost:${natsPort}`,
    user: "warren",
    password: Redacted.make(password),
    stream: "TLS_TEST",
    subjectPrefix: "tlstest",
    tls,
  })

  test("NATS: with the CA, the broker connects over TLS and JetStream works", async () => {
    const broker = await within(openBroker(brokerOptions({ caFile: ca })), 60_000)
    expect(broker).not.toBe("timeout")
    if (broker === "timeout") return
    try {
      expect((await broker.jsm.streams.info("TLS_TEST")).config.name).toBe("TLS_TEST")
      expect(broker.nc.info?.tls_required).toBe(true)
    } finally {
      await broker[Symbol.asyncDispose]()
    }
  }, 90_000)

  test("NATS: another authority, or no TLS, never connects", async () => {
    for (const tls of [{ caFile: otherCa }, undefined]) {
      const attempt = openBroker(brokerOptions(tls))
      const outcome = await within(
        attempt.then(
          () => "connected",
          () => "refused",
        ),
        5000,
      )
      expect(outcome).not.toBe("connected")
      // The broker retries forever by design; stop it if it ever gets through.
      void attempt.then((b) => b[Symbol.asyncDispose]()).catch(() => {})
    }
  }, 30_000)
})
