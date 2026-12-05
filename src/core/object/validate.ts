import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type PropertyDef,
  type PropertyValue,
} from "./descriptor"
import { ALL_OBJECT_TYPE_IDS, type ObjectKind, type ObjectTypeId } from "./types"

export type ValidationCode =
  | "not_object"
  | "unsupported_schema"
  | "missing_field"
  | "invalid_type"
  | "invalid_id"
  | "unknown_kind"
  | "unknown_type"
  | "forbidden_field"
  | "unknown_capability"
  | "unknown_field"
  | "duplicate_key"
  | "missing_property_def"
  | "type_mismatch"
  | "out_of_range"
  | "non_finite"
  | "domain_invalid"
  | "authority_conflict"
  | "invalid_state"
  | "limit_exceeded"
  | "unknown_reference"
  | "unsafe_content"
  | "cycle_detected"

export interface ValidationIssue {
  code: ValidationCode
  path: string
  message: string
  hint?: string
}

export interface ValidationResult {
  ok: boolean
  issues: ValidationIssue[]
}

const KINDS: ObjectKind[] = ["geometry", "dynamics", "state-machine"]
const KNOWN_TOP_LEVEL = new Set([
  "schemaVersion",
  "id",
  "objectType",
  "name",
  "kind",
  "summary",
  "structure",
  "propertyDefs",
  "properties",
  "state",
  "behaviors",
])

/** Structural + propertyDef consistency validation before domain checks. */
export function validateDescriptor(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = []

  if (!isRecord(input)) {
    return {
      ok: false,
      issues: [{ code: "not_object", path: "", message: "descriptor must be an object" }],
    }
  }

  for (const key of Object.keys(input)) {
    if (!KNOWN_TOP_LEVEL.has(key)) {
      issues.push({
        code: "unknown_field",
        path: key,
        message: `unknown top-level field "${key}"`,
        hint: "remove unknown fields or bump schemaVersion with an explicit contract change",
      })
    }
  }

  if (input.schemaVersion !== OBJECT_SCHEMA_VERSION) {
    issues.push({
      code: "unsupported_schema",
      path: "schemaVersion",
      message: `expected ${OBJECT_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
    })
  }

  requireNonEmptyString(input, "id", issues)
  if (typeof input.id === "string" && input.id && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(input.id)) {
    issues.push({
      code: "invalid_id",
      path: "id",
      message: "id must be alphanumeric with optional . _ : -",
    })
  }
  requireNonEmptyString(input, "name", issues)
  requireNonEmptyString(input, "summary", issues)

  if (!ALL_OBJECT_TYPE_IDS.includes(input.objectType as ObjectTypeId)) {
    issues.push({
      code: "unknown_type",
      path: "objectType",
      message: `unknown objectType ${String(input.objectType)}`,
      hint: `expected one of: ${ALL_OBJECT_TYPE_IDS.join(", ")}`,
    })
  }

  if (!KINDS.includes(input.kind as ObjectKind)) {
    issues.push({
      code: "unknown_kind",
      path: "kind",
      message: `unknown kind ${String(input.kind)}`,
    })
  }

  if (!isRecord(input.structure)) {
    issues.push({ code: "invalid_type", path: "structure", message: "must be an object" })
  }
  if (!isRecord(input.state)) {
    issues.push({ code: "invalid_type", path: "state", message: "must be an object" })
  }

  const defs = Array.isArray(input.propertyDefs) ? input.propertyDefs : null
  if (!defs) {
    issues.push({ code: "invalid_type", path: "propertyDefs", message: "must be an array" })
  } else {
    const seen = new Set<string>()
    defs.forEach((def, index) => {
      validatePropertyDef(def, index, issues)
      if (isRecord(def) && typeof def.key === "string" && def.key) {
        if (seen.has(def.key)) {
          issues.push({
            code: "duplicate_key",
            path: `propertyDefs[${index}].key`,
            message: `duplicate property key "${def.key}"`,
          })
        }
        seen.add(def.key)
      }
    })
  }

  if (!isRecord(input.properties)) {
    issues.push({ code: "invalid_type", path: "properties", message: "must be an object" })
  } else if (defs) {
    const defByKey = new Map<string, PropertyDef>()
    for (const def of defs) {
      if (isRecord(def) && typeof def.key === "string") {
        defByKey.set(def.key, def as unknown as PropertyDef)
      }
    }
    for (const [key, value] of Object.entries(input.properties)) {
      const def = defByKey.get(key)
      if (!def) {
        issues.push({
          code: "missing_property_def",
          path: `properties.${key}`,
          message: "no matching propertyDef",
        })
        continue
      }
      validatePropertyValue(def, value, `properties.${key}`, issues)
    }
    for (const def of defByKey.values()) {
      if (!(def.key in input.properties)) {
        issues.push({
          code: "missing_field",
          path: `properties.${def.key}`,
          message: "propertyDef has no corresponding properties value",
        })
      }
    }
  }

  if (!Array.isArray(input.behaviors)) {
    issues.push({ code: "invalid_type", path: "behaviors", message: "must be an array" })
  } else {
    const seen = new Set<string>()
    input.behaviors.forEach((behavior, index) => {
      if (!isRecord(behavior)) {
        issues.push({
          code: "invalid_type",
          path: `behaviors[${index}]`,
          message: "must be an object",
        })
        return
      }
      if (typeof behavior.id !== "string" || !behavior.id) {
        issues.push({
          code: "missing_field",
          path: `behaviors[${index}].id`,
          message: "required string",
        })
      } else if (seen.has(behavior.id)) {
        issues.push({
          code: "duplicate_key",
          path: `behaviors[${index}].id`,
          message: `duplicate behavior id "${behavior.id}"`,
        })
      } else {
        seen.add(behavior.id)
      }
      if (typeof behavior.label !== "string" || !behavior.label) {
        issues.push({
          code: "missing_field",
          path: `behaviors[${index}].label`,
          message: "required string",
        })
      }
    })
  }

  return { ok: issues.length === 0, issues }
}

export function assertValidDescriptor(input: unknown): asserts input is ObjectDescriptor {
  const result = validateDescriptor(input)
  if (!result.ok) {
    throw new Error(formatIssues(result.issues))
  }
}

export function formatIssues(issues: ValidationIssue[]): string {
  return issues.map((i) => `${i.code} @ ${i.path || "(root)"}: ${i.message}`).join("；")
}

export function validatePropertyValue(
  def: PropertyDef,
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  if (def.type === "number") {
    if (typeof value !== "number") {
      issues.push({
        code: "type_mismatch",
        path,
        message: `expected number, got ${typeof value}`,
      })
      return
    }
    if (!Number.isFinite(value)) {
      issues.push({
        code: "non_finite",
        path,
        message: "number must be finite",
        hint: "NaN and Infinity are not allowed",
      })
      return
    }
    if (def.min != null && value < def.min) {
      issues.push({
        code: "out_of_range",
        path,
        message: `value ${value} < min ${def.min}`,
      })
    }
    if (def.max != null && value > def.max) {
      issues.push({
        code: "out_of_range",
        path,
        message: `value ${value} > max ${def.max}`,
      })
    }
    return
  }

  if (def.type === "boolean") {
    if (typeof value !== "boolean") {
      issues.push({
        code: "type_mismatch",
        path,
        message: `expected boolean, got ${typeof value}`,
      })
    }
    return
  }

  if (typeof value !== "string") {
    issues.push({
      code: "type_mismatch",
      path,
      message: `expected string, got ${typeof value}`,
    })
  }
}

function validatePropertyDef(def: unknown, index: number, issues: ValidationIssue[]): void {
  if (!isRecord(def)) {
    issues.push({
      code: "invalid_type",
      path: `propertyDefs[${index}]`,
      message: "must be an object",
    })
    return
  }
  if (typeof def.key !== "string" || !def.key) {
    issues.push({
      code: "missing_field",
      path: `propertyDefs[${index}].key`,
      message: "required string",
    })
  }
  if (typeof def.label !== "string" || !def.label) {
    issues.push({
      code: "missing_field",
      path: `propertyDefs[${index}].label`,
      message: "required string",
    })
  }
  if (def.type !== "number" && def.type !== "string" && def.type !== "boolean") {
    issues.push({
      code: "invalid_type",
      path: `propertyDefs[${index}].type`,
      message: "invalid type",
    })
  }
  if (def.min != null && typeof def.min !== "number") {
    issues.push({
      code: "invalid_type",
      path: `propertyDefs[${index}].min`,
      message: "min must be a number",
    })
  }
  if (def.max != null && typeof def.max !== "number") {
    issues.push({
      code: "invalid_type",
      path: `propertyDefs[${index}].max`,
      message: "max must be a number",
    })
  }
  if (
    typeof def.min === "number" &&
    typeof def.max === "number" &&
    Number.isFinite(def.min) &&
    Number.isFinite(def.max) &&
    def.min > def.max
  ) {
    issues.push({
      code: "out_of_range",
      path: `propertyDefs[${index}]`,
      message: "min cannot be greater than max",
    })
  }
}

function requireNonEmptyString(
  input: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
): void {
  if (typeof input[key] !== "string" || !(input[key] as string)) {
    issues.push({ code: "missing_field", path: key, message: "required non-empty string" })
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

export function isPropertyValue(value: unknown): value is PropertyValue {
  return typeof value === "number" || typeof value === "string" || typeof value === "boolean"
}
