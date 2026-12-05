import { describe, expect, it } from "vitest"
import { createDiagnostics, redactDiagnostics } from "./diagnostics"

describe("redactDiagnostics", () => {
  it("redacts secret-like strings without structuredClone", () => {
    const diagnostics = createDiagnostics("req-1", "mock")
    diagnostics.errors.push("Authorization: Bearer sk-abcdefghijklmnop")
    diagnostics.rawResponse = "token sk-abcdefghijklmnop leaked"

    const out = redactDiagnostics(diagnostics)
    expect(JSON.stringify(out)).not.toContain("sk-abcdefghijklmnop")
    expect(out.errors[0]).toContain("[redacted]")
    expect(out).not.toBe(diagnostics)
  })

  it("accepts a Proxy-wrapped diagnostics object (Vue reactivity)", () => {
    const diagnostics = createDiagnostics("req-2", "openai")
    diagnostics.model = "gpt-test"
    diagnostics.errors.push("Bearer sk-proxyvalue123456")
    const proxied = new Proxy(diagnostics, {})

    expect(() => redactDiagnostics(proxied)).not.toThrow()
    const out = redactDiagnostics(proxied)
    expect(out.model).toBe("gpt-test")
    expect(out.errors[0]).toContain("[redacted]")
  })
})
