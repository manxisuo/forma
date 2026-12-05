import { restoreWithAdapter } from "@/core/object/adapter"
import type { PropertyDef, PropertyValue } from "@/core/object/descriptor"
import { getObjectAdapter } from "@/core/object/type-registry"
import { formatIssues, type ValidationIssue } from "@/core/object/validate"
import type { BuiltinSnapshot, EvolutionOp } from "./types"

/**
 * Built-in object evolution is deliberately minimal: only properties that already map to an
 * Adapter `setProperty` patch can evolve, so every domain constraint (ranges, authority)
 * stays in the adapter. Anything structural is reported as unsupported.
 */
export const BUILTIN_EVOLVABLE: Record<string, readonly string[]> = {
  "spring-oscillator": ["mass", "k", "damping"],
  triangle: ["showHelpers"],
  "tcp-state-machine": [],
}

export type BuiltinResult<T> =
  | { ok: true; value: T }
  | { ok: false; unsupported: boolean; issues: ValidationIssue[]; message: string }

function failure<T>(unsupported: boolean, issues: ValidationIssue[]): BuiltinResult<T> {
  return { ok: false, unsupported, issues, message: formatIssues(issues) }
}

/**
 * Built-in views keep their state in Vue refs and emit reactive proxies, which structuredClone
 * (used downstream when a view is seeded) rejects. Built-in states are plain JSON by contract,
 * so normalize them to detached plain data before evolving.
 */
export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function isBuiltinType(objectType: string): boolean {
  return objectType in BUILTIN_EVOLVABLE
}

export function evolvableKeys(objectType: string): readonly string[] {
  return BUILTIN_EVOLVABLE[objectType] ?? []
}

export function snapshotBuiltin(objectType: string, state: unknown): BuiltinSnapshot {
  const adapter = getObjectAdapter(objectType)
  const properties: Record<string, PropertyValue> = {}
  if (adapter) {
    const described = adapter.describe(state)
    for (const key of evolvableKeys(objectType)) {
      if (key in described.properties) properties[key] = described.properties[key]
    }
  }
  return { kind: "builtin", objectType, properties }
}

/** Labels / units for diff display, taken from the live propertyDefs. */
export function builtinPropertyDefs(objectType: string, state: unknown): PropertyDef[] {
  const adapter = getObjectAdapter(objectType)
  return adapter ? adapter.describe(state).propertyDefs : []
}

function applyProperties(
  objectType: string,
  state: unknown,
  entries: Array<{ key: string; value: PropertyValue; path: string }>,
): BuiltinResult<unknown> {
  const adapter = getObjectAdapter(objectType)
  if (!adapter) {
    return failure(false, [
      { code: "unknown_type", path: "object", message: `no adapter for ${objectType}` },
    ])
  }
  const allowed = evolvableKeys(objectType)
  let current = state
  for (const entry of entries) {
    if (!allowed.includes(entry.key)) {
      const hint = allowed.length
        ? `evolvable properties of ${objectType}: ${allowed.join(", ")}`
        : `${objectType} has no evolvable properties`
      return failure(true, [
        {
          code: "unsupported_schema",
          path: entry.path,
          message: `property "${entry.key}" cannot be evolved on ${objectType}`,
          hint,
        },
      ])
    }
    const result = adapter.applyPatch(current, {
      op: "setProperty",
      key: entry.key,
      value: entry.value,
    })
    if (!result.ok) {
      return failure(false, [
        { code: "out_of_range", path: entry.path, message: `${entry.key}: ${result.message}` },
      ])
    }
    current = result.state
  }

  // Full validate path: the candidate must survive describe -> restore.
  const restored = restoreWithAdapter(adapter, adapter.describe(current))
  if (!restored.ok) {
    return failure(
      false,
      restored.issues.map((issue) => ({ ...issue, path: `candidate.${issue.path}` })),
    )
  }
  return { ok: true, value: current }
}

export interface BuiltinEvolved {
  before: BuiltinSnapshot
  after: BuiltinSnapshot
  state: unknown
}

export function evolveBuiltin(
  objectType: string,
  state: unknown,
  ops: EvolutionOp[],
): BuiltinResult<BuiltinEvolved> {
  const entries: Array<{ key: string; value: PropertyValue; path: string }> = []
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index]
    if (op.op !== "set-property") {
      return failure(true, [
        {
          code: "unsupported_schema",
          path: `patch.ops[${index}].op`,
          message: `"${op.op}" is a declarative-object op; built-in ${objectType} only supports set-property`,
        },
      ])
    }
    entries.push({ key: op.key, value: op.value, path: `patch.ops[${index}]` })
  }
  const next = applyProperties(objectType, state, entries)
  if (!next.ok) return next
  return {
    ok: true,
    value: {
      before: snapshotBuiltin(objectType, state),
      after: snapshotBuiltin(objectType, next.value),
      state: next.value,
    },
  }
}

/** Undo / redo: re-apply the stored evolvable properties through the same validated path. */
export function restoreBuiltinSnapshot(
  objectType: string,
  state: unknown,
  snapshot: BuiltinSnapshot,
): BuiltinResult<unknown> {
  if (snapshot.objectType !== objectType) {
    return failure(false, [
      {
        code: "domain_invalid",
        path: "snapshot.objectType",
        message: `snapshot is for ${snapshot.objectType}, object is ${objectType}`,
      },
    ])
  }
  const current = snapshotBuiltin(objectType, state)
  const entries = Object.entries(snapshot.properties)
    .filter(([key, value]) => current.properties[key] !== value)
    .map(([key, value]) => ({ key, value, path: `snapshot.properties.${key}` }))
  return applyProperties(objectType, state, entries)
}
