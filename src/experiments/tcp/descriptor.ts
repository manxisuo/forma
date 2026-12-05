import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectIdentity,
  type ObjectPatch,
  type PatchResult,
} from "@/core/object/descriptor"
import { validatePatch } from "@/core/object/patch"
import type { LogEntry } from "@/core/object/types"
import {
  formatIssues,
  isFiniteNumber,
  isRecord,
  type ValidationIssue,
  type ValidationResult,
} from "@/core/object/validate"
import { assertProjectionAgreement } from "@/core/object/authority"
import {
  applyTcpEvent,
  availableEvents,
  createTcpState,
  resetTcp,
  TCP_EVENT_LABELS,
  TCP_NODES,
  TCP_TRANSITIONS,
  type TcpEvent,
  type TcpRuntimeState,
  type TcpStateName,
} from "./model"

const TCP_STATES = new Set(TCP_NODES.map((node) => node.id))

export const TCP_DEMO_IDENTITY = {
  id: "tcp-demo",
  name: "TCP 状态机",
  summary: "精简版 TCP 连接状态机，事件驱动状态转换并记录历史。",
}

export function describeTcp(state: TcpRuntimeState, identity?: ObjectIdentity): ObjectDescriptor {
  const events = availableEvents(state)
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: identity?.id ?? TCP_DEMO_IDENTITY.id,
    objectType: "tcp-state-machine",
    name: identity?.name ?? TCP_DEMO_IDENTITY.name,
    kind: "state-machine",
    summary: identity?.summary ?? TCP_DEMO_IDENTITY.summary,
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

export function validateTcpDomain(descriptor: ObjectDescriptor): ValidationResult {
  const issues: ValidationIssue[] = []
  const s = descriptor.state
  const current = s.current

  if (typeof current !== "string" || !TCP_STATES.has(current as TcpStateName)) {
    issues.push({
      code: "domain_invalid",
      path: "state.current",
      message: `unknown TCP state ${String(current)}`,
    })
  }

  if (!isFiniteNumber(s.seq) || (s.seq as number) < 0 || !Number.isInteger(s.seq)) {
    issues.push({
      code: "invalid_state",
      path: "state.seq",
      message: "seq must be a non-negative integer",
    })
  }

  if (!Array.isArray(s.history)) {
    issues.push({
      code: "invalid_type",
      path: "state.history",
      message: "history must be an array",
    })
  } else {
    s.history.forEach((entry, index) => {
      if (!isRecord(entry)) {
        issues.push({
          code: "invalid_state",
          path: `state.history[${index}]`,
          message: "history entry must be an object",
        })
        return
      }
      if (!isFiniteNumber(entry.id)) {
        issues.push({
          code: "invalid_state",
          path: `state.history[${index}].id`,
          message: "history id must be a finite number",
        })
      }
      if (typeof entry.title !== "string" || typeof entry.detail !== "string") {
        issues.push({
          code: "invalid_state",
          path: `state.history[${index}]`,
          message: "history entry requires title and detail strings",
        })
      }
      if (
        entry.tone != null &&
        entry.tone !== "ok" &&
        entry.tone !== "reject" &&
        entry.tone !== "info"
      ) {
        issues.push({
          code: "invalid_state",
          path: `state.history[${index}].tone`,
          message: "tone must be ok | reject | info",
        })
      }
    })

    if (typeof s.seq === "number" && s.history.length > 0) {
      const maxId = Math.max(...s.history.map((entry) => Number((entry as LogEntry).id) || 0))
      if (s.seq < maxId) {
        issues.push({
          code: "authority_conflict",
          path: "state.seq",
          message: `seq ${s.seq} is behind history max id ${maxId}`,
        })
      }
    }
  }

  if (issues.length) return { ok: false, issues }

  const candidate = materializeTcp(descriptor)
  const projected = describeTcp(candidate)
  return assertProjectionAgreement({
    projected,
    incomingProperties: descriptor.properties,
    authoritativeKeys: ["current", "historyLength"],
    derivedNumberKeys: ["availableEvents"],
    epsilon: 0,
  })
}

export function materializeTcp(descriptor: ObjectDescriptor): TcpRuntimeState {
  const s = descriptor.state
  return {
    current: s.current as TcpStateName,
    seq: s.seq as number,
    history: (s.history as LogEntry[]).map((entry) => ({ ...entry })),
  }
}

export function hydrateTcp(descriptor: ObjectDescriptor): TcpRuntimeState {
  const domain = validateTcpDomain(descriptor)
  if (!domain.ok) {
    throw new Error(formatIssues(domain.issues))
  }
  return materializeTcp(descriptor)
}

export function applyTcpPatch(
  state: TcpRuntimeState,
  patch: ObjectPatch,
): PatchResult<TcpRuntimeState> {
  const current = describeTcp(state)
  const gate = validatePatch(current, patch)
  if (!gate.ok) {
    return { ok: false, message: gate.message, state }
  }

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
    return applyTcpComposite(state, ["active_open", "recv_syn_ack"], "client handshake")
  }

  if (patch.behaviorId === "serverHandshake") {
    return applyTcpComposite(state, ["passive_open", "recv_syn", "recv_ack"], "server handshake")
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

/**
 * Composite behaviors are atomic for domain state:
 * success → commit final state (including intermediate history from the trial run)
 * failure → keep the original state unchanged (no partial transitions).
 * Rejected single-event history is intentionally NOT applied on failure.
 */
export function applyTcpComposite(
  state: TcpRuntimeState,
  events: TcpEvent[],
  label: string,
): PatchResult<TcpRuntimeState> {
  let next: TcpRuntimeState = {
    current: state.current,
    seq: state.seq,
    history: state.history.map((entry) => ({ ...entry })),
  }

  for (const event of events) {
    const result = applyTcpEvent(next, event)
    if (!result.ok) {
      return {
        ok: false,
        message: `${label} failed at ${event}: ${result.message}`,
        state,
      }
    }
    next = result.state
  }

  return { ok: true, message: label, state: next }
}

export function createDefaultTcpState(): TcpRuntimeState {
  return createTcpState()
}
