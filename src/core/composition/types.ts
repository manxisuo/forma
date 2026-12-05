import type { DeclarativeObjectDefinition, DeclarativeState, Value } from "@/core/declarative/types"

export const COMPOSITION_SCHEMA_VERSION = 1 as const

export type PortDirection = "input" | "output"
export type PortDataType = "number" | "string" | "boolean" | "event"
export type PortKind = "data" | "event" | "control"
export type ConnectionType = "data" | "event" | "control"
export type PropagationStatus = "applied" | "unchanged" | "ignored" | "failed"
export type ControlMode = "autonomous" | "externally-controlled"

/** How a port maps onto a declarative child runtime. */
export type PortBind =
  | { kind: "currentState" }
  | { kind: "running" }
  | { kind: "parameter" | "computed" | "variable"; key: string }
  | { kind: "force-state" }
  /** Output: emits when currentState changes (event binding source). */
  | { kind: "state-changed" }
  /** Input: dispatch this event when an event connection fires. */
  | { kind: "accept-event"; event: string }

export interface ObjectPort {
  id: string
  name: string
  direction: PortDirection
  dataType: PortDataType
  /** Optional; inferred from bind when omitted (backward compatible). */
  kind?: PortKind
  bind: PortBind
}

export interface CompositeChild {
  childId: string
  label: string
  /** Embedded definition cloned per composite instance (v1). */
  definition: DeclarativeObjectDefinition
  ports: ObjectPort[]
  layout?: { x: number; y: number }
}

export interface ControlRule {
  when: { equals: Value }
  then:
    | { kind: "force-state"; state: string }
    | { kind: "set-running"; running: boolean }
    | { kind: "release" }
}

/** Event: map source payload (e.g. new state id) onto a target event name. */
export interface EventMapRule {
  when: { equals: Value }
  dispatch: string
}

export interface ObjectConnection {
  id: string
  type: ConnectionType
  from: { childId: string; portId: string }
  to: { childId: string; portId: string }
  /** Required for control connections. */
  rules?: ControlRule[]
  /** Optional for event connections; overrides accept-event.bind.event when matched. */
  eventMap?: EventMapRule[]
  enabled?: boolean
}

export interface CompositeObjectDefinition {
  schemaVersion: typeof COMPOSITION_SCHEMA_VERSION
  compositionId: string
  metadata: { name: string; description?: string }
  children: CompositeChild[]
  connections: ObjectConnection[]
}

export interface PropagationEntry {
  id: number
  at: number
  connectionId: string
  type: ConnectionType
  from: string
  to: string
  sourceValue?: Value
  action: string
  status: PropagationStatus
  /** @deprecated Prefer `status`; kept so older UI can show ok/fail quickly. */
  ok: boolean
  message: string
}

/** Persistable composite instance snapshot. */
export interface CompositeInstanceState {
  compositionId: string
  definition: CompositeObjectDefinition
  childStates: Record<string, DeclarativeState>
  /** Composition-level running flag (shared clock advances children when true). */
  running: boolean
  time: number
}

export function inferPortKind(port: ObjectPort): PortKind {
  if (port.kind) return port.kind
  switch (port.bind.kind) {
    case "force-state":
      return "control"
    case "running":
      return port.direction === "input" ? "control" : "data"
    case "state-changed":
    case "accept-event":
      return "event"
    default:
      return "data"
  }
}
