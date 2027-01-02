import { mkdir } from "node:fs/promises"
import { buildApp } from "./app.ts"
import { ScriptedModel } from "./model.ts"

const dataDir = process.env.DATA_DIR ?? ".data"
await mkdir(dataDir, { recursive: true })

const app = buildApp({ model: new ScriptedModel({}), dataDir })
const server = Bun.serve({ port: Number(process.env.PORT ?? 3000), fetch: app.fetch })
console.log(`agent example on ${server.url}`)
