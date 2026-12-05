import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectPatch,
  type PatchResult,
} from "@/core/object/descriptor"
import type { LogEntry } from "@/core/object/types"
import {
  applyTcpEvent,
  availableEvents,
  createTcpState,
  resetTcp,
  TCP_EVENT_LABELS,
  TCP_TRANSITIONS,
  type TcpEvent,
  type TcpRuntimeState,
  type TcpStateName,
} from "./model"

export function describeTcp(state: TcpRuntimeState): ObjectDescriptor {
  const events = availableEvents(state)
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: "tcp-demo",
    name: "TCP 状态机",
    kind: "state-machine",
    summary: "精简版 TCP 连接状态机，事件驱动状态转换并记录历史。",
    structure: {
      role: "peer",
      transitionCount: TCP_TRANSITIONS.length,
    },
    propertyDefs: [
      { key: "current", label: "当前状态", type: "string" },
      { key: "availableEvents", label: "可用事件", type: "number" },
      { key: "historyLength", label: "历史条数", type: "number" },
    ],
    properties: {
      current: state.current,
      availableEvents: events.length,
      historyLength: state.history.length,
    },
    state: {
      current: state.current,
      seq: state.seq,
      history: state.history.map((entry) => ({ ...entry })),
    },
    behaviors: [
      ...events.map((event) => ({
        id: `event:${event}`,
        label: TCP_EVENT_LABELS[event],
      })),
      { id: "reset", label: "重置到 CLOSED" },
      {
        id: "clientHandshake",
        label: "客户端握手到 ESTABLISHED",
        enabled: state.current === "CLOSED",
      },
      {
        id: "serverHandshake",
        label: "服务端握手到 ESTABLISHED",
        enabled: state.current === "CLOSED",
      },
    ],
  }
}

export function hydrateTcp(descriptor: ObjectDescriptor): TcpRuntimeState {
  const s = descriptor.state
  const current = (typeof s.current === "string" ? s.current : "CLOSED") as TcpStateName
  const seq = typeof s.seq === "number" ? s.seq : 1
  const history = Array.isArray(s.history) ? (s.history as LogEntry[]) : createTcpState().history
  return { current, seq, history: history.map((entry) => ({ ...entry })) }
}

export function applyTcpPatch(
  state: TcpRuntimeState,
  patch: ObjectPatch,
): PatchResult<TcpRuntimeState> {
  if (patch.op === "setProperty") {
    return {
      ok: false,
      message: `property ${patch.key} is not writable`,
      state,
    }
  }

  if (patch.behaviorId === "reset") {
    return { ok: true, message: "reset", state: resetTcp() }
  }

  if (patch.behaviorId === "clientHandshake") {
    let next = state
    for (const event of ["active_open", "recv_syn_ack"] as TcpEvent[]) {
      const result = applyTcpEvent(next, event)
      next = result.state
      if (!result.ok) {
        return { ok: false, message: result.message, state: next }
      }
    }
    return { ok: true, message: "client handshake", state: next }
  }

  if (patch.behaviorId === "serverHandshake") {
    let next = state
    for (const event of ["passive_open", "recv_syn", "recv_ack"] as TcpEvent[]) {
      const result = applyTcpEvent(next, event)
      next = result.state
      if (!result.ok) {
        return { ok: false, message: result.message, state: next }
      }
    }
    return { ok: true, message: "server handshake", state: next }
  }

  if (patch.behaviorId.startsWith("event:")) {
    const event = patch.behaviorId.slice(6) as TcpEvent
    const result = applyTcpEvent(state, event)
    return {
      ok: result.ok,
      message: result.message,
      state: result.state,
    }
  }

  return { ok: false, message: `unknown behavior ${patch.behaviorId}`, state }
}
