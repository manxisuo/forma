import type { ObjectKind, ObjectTypeId } from "./types"

/** Schema version for LLM/runtime contract. Bump only on breaking changes. */
export const OBJECT_SCHEMA_VERSION = 1 as const

/** Optional per-instance identity passed to describe*(); defaults keep demo ids. */
export interface ObjectIdentity {
  id: string
  name?: string
  summary?: string
}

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
  /** Instance identity (unique per object). */
  id: string
  /** Domain model type; selects the adapter/factory. Not an instance id. */
  objectType: ObjectTypeId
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
