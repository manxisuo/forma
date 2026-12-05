import { describe, expect, it } from "vitest"
import { validateDescriptor } from "@/core/object/validate"
import { applyTcpPatch, describeTcp, hydrateTcp } from "./descriptor"
import { resetTcp } from "./model"

describe("tcp descriptor contract", () => {
  it("round-trips discrete state and history", () => {
    let state = resetTcp()
    state = applyTcpPatch(state, { op: "invoke", behaviorId: "event:active_open" }).state
    state = applyTcpPatch(state, { op: "invoke", behaviorId: "event:recv_syn_ack" }).state

    const descriptor = describeTcp(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)
    expect(descriptor.properties.current).toBe("ESTABLISHED")

    const restored = hydrateTcp(descriptor)
    expect(restored.current).toBe("ESTABLISHED")
    expect(restored.history[0]?.title).toContain("ESTABLISHED")
  })

  it("rejects illegal events through the same patch channel", () => {
    const result = applyTcpPatch(resetTcp(), {
      op: "invoke",
      behaviorId: "event:recv_ack",
    })
    expect(result.ok).toBe(false)
    expect(result.state.current).toBe("CLOSED")
    expect(result.state.history[0]?.tone).toBe("reject")
  })

  it("supports handshake behaviors as object evolution shortcuts", () => {
    const result = applyTcpPatch(resetTcp(), {
      op: "invoke",
      behaviorId: "clientHandshake",
    })
    expect(result.ok).toBe(true)
    expect(result.state.current).toBe("ESTABLISHED")
    expect(describeTcp(result.state).behaviors.some((b) => b.id === "event:close")).toBe(true)
  })
})
