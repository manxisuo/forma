const PATTERNS: Array<[RegExp, string]> = [
  [/(authorization["']?\s*[:=]\s*["']?)(bearer\s+)?[^\s"',}]+/gi, "$1[redacted]"],
  [/(x-forma-api-key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1[redacted]"],
  [/(api[_-]?key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1[redacted]"],
  [/bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redacted]"],
  [/\bsk-[A-Za-z0-9_-]{8,}/g, "sk-[redacted]"],
]

/** Best-effort removal of API-key-like material from text that may be displayed or logged. */
export function redactSecrets(text: string): string {
  let out = text
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement)
  return out
}

/** Deep-copy JSON-like data with all string values redacted and secret-named keys masked. */
export function redactDeep<T>(value: T): T {
  if (typeof value === "string") return redactSecrets(value) as unknown as T
  if (Array.isArray(value)) return value.map((item) => redactDeep(item)) as unknown as T
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = /^(api[_-]?key|authorization|token|secret)$/i.test(key)
        ? "[redacted]"
        : redactDeep(child)
    }
    return out as T
  }
  return value
}
