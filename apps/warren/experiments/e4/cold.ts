const pkg = process.argv[2]!
const t0 = performance.now()
let ok = true,
  err = ""
try {
  await import(pkg)
} catch (e) {
  ok = false
  err = String((e as Error).message).slice(0, 200)
}
process.stdout.write(
  `${JSON.stringify({ pkg, ok, err, importMs: Math.round(performance.now() - t0), rssMb: Math.round(process.memoryUsage.rss() / 1e6) })}\n`,
)
process.exit(0)
