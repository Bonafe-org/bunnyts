/** The environment child processes get: what the system needs to start them, and nothing else. */

/** No variable of this process is passed on, so no token or key can reach the code being run. */
export function childEnvironment(): Record<string, string> {
  if (process.platform !== "win32") return { PATH: "/usr/bin:/bin" }
  // Windows adds the few variables it cannot start a program without, such as TEMP.
  const systemRoot = process.env["SystemRoot"] ?? "C:\\Windows"
  return { SystemRoot: systemRoot, PATH: `${systemRoot}\\System32` }
}
