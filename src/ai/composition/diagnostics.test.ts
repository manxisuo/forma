import { describe, expect, it } from "vitest"
import {
  accumulateUsage,
  createCompositionDiagnostics,
  redactCompositionDiagnostics,
} from "./diagnostics"

describe("composition diagnostics", () => {
  it("accumulates provider-reported usage without inventing tokens", () => {
    const diagnostics = createCompositionDiagnostics("req-1", "openai-compatible")
    accumulateUsage(diagnostics, { promptTokens: 10, completionTokens: 4, totalTokens: 14 })
    accumulateUsage(diagnostics, { promptTokens: 20, completionTokens: 6, totalTokens: 26 })
    expect(diagnostics.usage).toEqual({
      promptTokens: 30,
      completionTokens: 10,
      totalTokens: 40,
    })
  })

  it("ignores missing usage instead of estimating", () => {
    const diagnostics = createCompositionDiagnostics("req-2", "mock")
    accumulateUsage(diagnostics, undefined)
    expect(diagnostics.usage).toBeUndefined()
  })

  it("redacts secrets in errors and repair log", () => {
    const diagnostics = createCompositionDiagnostics("req-3", "openai-compatible")
    diagnostics.errors.push("upstream failed with key sk-abcdefghijklmnopqrstuvwxyz012345")
    diagnostics.repairLog.push({
      attempt: 1,
      stage: "planning",
      reason: "bearer sk-abcdefghijklmnopqrstuvwxyz012345 rejected",
    })
    const redacted = redactCompositionDiagnostics(diagnostics)
    expect(redacted.errors[0]).not.toMatch(/sk-[a-z0-9]{20,}/i)
    expect(redacted.repairLog[0].reason).not.toMatch(/sk-[a-z0-9]{20,}/i)
  })
})
