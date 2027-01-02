/** A program that speaks the protocol, and misbehaves when asked to. */
const mode = process.argv[2] ?? "sum"
const decoder = new TextDecoder()
let text = ""
for await (const chunk of Bun.stdin.stream()) {
  text += decoder.decode(chunk, { stream: true })
  for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n")) {
    const { id, args } = JSON.parse(text.slice(0, end))
    text = text.slice(end + 1)
    if (mode === "hang") await new Promise(() => setInterval(() => {}, 1000))
    if (mode === "exit") process.exit(3)
    if (mode === "garbage") console.log("not json")
    else if (mode === "wrong-id") console.log(JSON.stringify({ id: id + 1, ok: true, value: 0 }))
    else if (mode === "fail") {
      console.log(JSON.stringify({ id, ok: false, error: { name: "RangeError", message: "no" } }))
    } else if (mode === "env") {
      console.log(JSON.stringify({ id, ok: true, value: Object.keys(process.env) }))
    } else {
      const started = Bun.nanoseconds()
      const value = (args[0] as number[]).reduce((total, x) => total + x * x, 0)
      console.log(JSON.stringify({ id, ok: true, value, computeNs: Bun.nanoseconds() - started }))
    }
  }
}
export {}
