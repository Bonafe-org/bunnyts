/** Numbers as the lab shows them, in the reader's language. */
export interface Formatter {
  readonly time: (ns: number) => string
  readonly bytes: (bytes: number) => string
  readonly percent: (fraction: number) => string
  readonly integer: (value: number) => string
  readonly seconds: (ms: number) => string
}

export function createFormatter(tag: string): Formatter {
  const digits = new Intl.NumberFormat(tag, { maximumSignificantDigits: 3 })
  const whole = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 })
  const signed = new Intl.NumberFormat(tag, {
    style: "percent",
    signDisplay: "exceptZero",
    maximumFractionDigits: 1,
  })
  const short = (value: number) => (Math.abs(value) >= 1000 ? whole : digits).format(value)
  return {
    time: (ns) => {
      if (ns < 1e3) return `${short(ns)} ns`
      return ns < 1e6 ? `${short(ns / 1e3)} µs` : `${short(ns / 1e6)} ms`
    },
    bytes: (bytes) => (bytes < 1024 ? `${short(bytes)} B` : `${short(bytes / 1024)} KiB`),
    percent: (fraction) => signed.format(fraction),
    integer: (value) => whole.format(value),
    seconds: (ms) => `${digits.format(ms / 1000)} s`,
  }
}
