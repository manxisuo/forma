import { describe, expect, it } from "vitest"
import { applyTcpEvent, availableEvents, createTcpState, resetTcp } from "./model"

describe("tcp model", () => {
  it("starts closed with passive and active open available", () => {
    const state = createTcpState()
    expect(state.current).toBe("CLOSED")
    expect(availableEvents(state)).toEqual(expect.arrayContaining(["passive_open", "active_open"]))
  })

  it("completes a client handshake", () => {
    let state = resetTcp()
    state = applyTcpEvent(state, "active_open").state
    expect(state.current).toBe("SYN_SENT")
    state = applyTcpEvent(state, "recv_syn_ack").state
    expect(state.current).toBe("ESTABLISHED")
  })

  it("rejects illegal events and records history", () => {
    const result = applyTcpEvent(resetTcp(), "recv_ack")
    expect(result.ok).toBe(false)
    expect(result.state.current).toBe("CLOSED")
    expect(result.state.history[0]?.tone).toBe("reject")
  })

  it("closes an established connection through FIN_WAIT path", () => {
    let state = resetTcp()
    state = applyTcpEvent(state, "active_open").state
    state = applyTcpEvent(state, "recv_syn_ack").state
    state = applyTcpEvent(state, "close").state
    expect(state.current).toBe("FIN_WAIT_1")
    state = applyTcpEvent(state, "recv_ack").state
    expect(state.current).toBe("FIN_WAIT_2")
    state = applyTcpEvent(state, "recv_fin").state
    expect(state.current).toBe("TIME_WAIT")
    state = applyTcpEvent(state, "timeout").state
    expect(state.current).toBe("CLOSED")
  })
})
