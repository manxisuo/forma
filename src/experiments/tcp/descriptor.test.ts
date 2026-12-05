import { describe, expect, it } from "vitest"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateDescriptor } from "@/core/object/validate"
import { tcpAdapter } from "./adapter"
import { applyTcpComposite, applyTcpPatch, describeTcp, validateTcpDomain } from "./descriptor"
import { resetTcp } from "./model"

describe("tcp descriptor contract", () => {
  it("round-trips discrete state and history", () => {
    let state = resetTcp()
    state = applyTcpPatch(state, { op: "invoke", behaviorId: "event:active_open" }).state
    state = applyTcpPatch(state, { op: "invoke", behaviorId: "event:recv_syn_ack" }).state

    const descriptor = describeTcp(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)
    expect(descriptor.properties.current).toBe("ESTABLISHED")

    const restored = restoreWithAdapter(tcpAdapter, descriptor)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.state.current).toBe("ESTABLISHED")
    expect(restored.state.history[0]?.title).toContain("ESTABLISHED")
  })

  it("rejects unavailable events at the patch gate without mutating state", () => {
    const before = resetTcp()
    const result = applyTcpPatch(before, {
      op: "invoke",
      behaviorId: "event:recv_ack",
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain("unknown behavior")
    expect(result.state).toEqual(before)

    const bad = describeTcp(resetTcp())
    bad.state = { ...bad.state, current: "NO_SUCH_STATE" }
    expect(validateTcpDomain(bad).ok).toBe(false)
  })

  it("keeps composite event sequences atomic on mid-failure", () => {
    const state = resetTcp()
    const before = structuredClone(state)
    // First step succeeds (CLOSED → SYN_SENT), second is illegal from SYN_SENT.
    const failed = applyTcpComposite(state, ["active_open", "recv_ack"], "broken handshake")
    expect(failed.ok).toBe(false)
    expect(failed.message).toContain("failed at recv_ack")
    expect(failed.state).toEqual(before)
    expect(failed.state.current).toBe("CLOSED")
  })

  it("commits composite handshake only after all steps succeed", () => {
    const result = applyTcpPatch(resetTcp(), {
      op: "invoke",
      behaviorId: "clientHandshake",
    })
    expect(result.ok).toBe(true)
    expect(result.state.current).toBe("ESTABLISHED")
    expect(describeTcp(result.state).behaviors.some((b) => b.id === "event:close")).toBe(true)
  })
})
