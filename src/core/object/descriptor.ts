import type { ObjectKind } from "./types"

/** Schema version for LLM/runtime contract. Bump only on breaking changes. */
export const OBJECT_SCHEMA_VERSION = 1 as const

export type PropertyValue = number | string | boolean

export interface PropertyDef {
  key: string
  label: string
  type: "number" | "string" | "boolean"
  unit?: string
  /** When true, ObjectInspector may emit setProperty patches. */
  writable?: boolean
  min?: number
  max?: number
  step?: number
}

export interface BehaviorDef {
  id: string
  label: string
  enabled?: boolean
}

/**
 * Serializable object contract shared by all Phase 1 experiments.
 * Domain math stays in experiment models; this is what inspectors,
 * restore, and a future LLM reason about.
 */
export interface ObjectDescriptor {
  schemaVersion: typeof OBJECT_SCHEMA_VERSION
  id: string
  name: string
  kind: ObjectKind
  summary: string
  structure: Record<string, unknown>
  propertyDefs: PropertyDef[]
  properties: Record<string, PropertyValue>
  /** Opaque-to-runtime domain snapshot used for restore. */
  state: Record<string, unknown>
  behaviors: BehaviorDef[]
}

export type ObjectPatch =
  { op: "setProperty"; key: string; value: PropertyValue } | { op: "invoke"; behaviorId: string }

export interface PatchResult<TState> {
  ok: boolean
  message: string
  state: TState
}
