import type { ObjectDescriptor, PropertyValue } from "./descriptor"
import { type ValidationIssue, type ValidationResult } from "./validate"

/**
 * State is the domain authority. Properties are an observational projection.
 * On restore we never trust properties to override state; we only accept the
 * descriptor when writable property projections agree with state-derived values.
 */
export function assertProjectionAgreement(options: {
  projected: ObjectDescriptor
  incomingProperties: Record<string, PropertyValue>
  /** Keys that must match exactly (writable / identity projections). */
  authoritativeKeys: string[]
  /** Keys compared with numeric tolerance (derived read-only numbers). */
  derivedNumberKeys?: string[]
  epsilon?: number
}): ValidationResult {
  const issues: ValidationIssue[] = []
  const { projected, incomingProperties, authoritativeKeys } = options
  const epsilon = options.epsilon ?? 1e-6

  for (const key of authoritativeKeys) {
    const expected = projected.properties[key]
    const actual = incomingProperties[key]
    if (actual === undefined) {
      issues.push({
        code: "authority_conflict",
        path: `properties.${key}`,
        message: `missing projection for authoritative key "${key}"`,
        hint: "properties must include projections of state; state remains the restore source",
      })
      continue
    }
    if (!valuesEqual(expected, actual, 0)) {
      issues.push({
        code: "authority_conflict",
        path: `properties.${key}`,
        message: `properties.${key}=${String(actual)} conflicts with state projection ${String(expected)}`,
        hint: "edit state (authority) or make properties match; do not keep divergent copies",
      })
    }
  }

  for (const key of options.derivedNumberKeys ?? []) {
    const expected = projected.properties[key]
    const actual = incomingProperties[key]
    if (typeof expected === "number" && typeof actual === "number") {
      if (!valuesEqual(expected, actual, epsilon)) {
        issues.push({
          code: "authority_conflict",
          path: `properties.${key}`,
          message: `derived property ${key}=${actual} disagrees with state projection ${expected}`,
          hint: "derived properties are recomputed from state; keep them in sync or omit hand edits",
        })
      }
    }
  }

  return { ok: issues.length === 0, issues }
}

function valuesEqual(a: PropertyValue, b: PropertyValue, epsilon: number): boolean {
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= epsilon
  }
  return a === b
}
