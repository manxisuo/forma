import { describe, expect, it } from "vitest"
import { springAdapter } from "@/experiments/spring/adapter"
import { resetSpring } from "@/experiments/spring/model"
import { tcpAdapter } from "@/experiments/tcp/adapter"
import { resetTcp } from "@/experiments/tcp/model"
import { triangleAdapter } from "@/experiments/triangle/adapter"
import { resetTriangle } from "@/experiments/triangle/model"
import { applyPatchWithAdapter, restoreWithAdapter } from "./adapter"

describe("object adapter protocol", () => {
  it("restores all three experiments through the same restore entry", () => {
    expect(restoreWithAdapter(triangleAdapter, triangleAdapter.describe(resetTriangle())).ok).toBe(
      true,
    )
    expect(restoreWithAdapter(springAdapter, springAdapter.describe(resetSpring())).ok).toBe(true)
    expect(restoreWithAdapter(tcpAdapter, tcpAdapter.describe(resetTcp())).ok).toBe(true)
  })

  it("applies patches through adapters without mutating the previous state object", () => {
    const state = resetSpring()
    const result = applyPatchWithAdapter(springAdapter, state, {
      op: "setProperty",
      key: "damping",
      value: 1.5,
    })
    expect(result.ok).toBe(true)
    expect(result.state.params.damping).toBeCloseTo(1.5)
    expect(state.params.damping).toBeCloseTo(0.4)
  })
})
