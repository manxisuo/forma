import type { DeclarativeObjectDefinition, DeclarativeState, Value } from "@/core/declarative/types"

export const COMPOSITION_SCHEMA_VERSION = 1 as const

export type PortDirection = "input" | "output"
export type PortDataType = "number" | "string" | "boolean" | "event"

/** How a port maps onto a declarative child runtime. */
export type PortBind =
  | { kind: "currentState" }
  | { kind: "running" }
  | { kind: "parameter" | "computed" | "variable"; key: string }
  | { kind: "force-state" }

export interface ObjectPort {
  id: string
  name: string
  direction: PortDirection
  dataType: PortDataType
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
  then: { kind: "force-state"; state: string } | { kind: "set-running"; running: boolean }
}

export interface ObjectConnection {
  id: string
  /** v1 only supports control. */
  type: "control"
  from: { childId: string; portId: string }
  to: { childId: string; portId: string }
  rules: ControlRule[]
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
  from: string
  to: string
  sourceValue: Value
  action: string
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
