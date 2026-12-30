/** Resident memory of another process, in bytes; 0 when it has already ended. */
export async function residentBytes(pid: number): Promise<number> {
  const windows = process.platform === "win32"
  const command = windows
    ? ["powershell", "-NoProfile", "-Command", `(Get-Process -Id ${pid}).WorkingSet64`]
    : ["ps", "-o", "rss=", "-p", String(pid)]
  const child = Bun.spawn(command, { stdout: "pipe", stderr: "ignore" })
  const value = Number.parseInt(await new Response(child.stdout).text(), 10)
  await child.exited
  return Number.isFinite(value) ? value * (windows ? 1 : 1024) : 0
}
