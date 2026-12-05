import type { BuiltinObjectTypeId } from "./types"
import { OBJECT_TYPE_IDS } from "./types"
import { isRecord, type ValidationIssue, type ValidationResult } from "./validate"

/** Schema version of the LLM-facing blueprint contract. */
export const BLUEPRINT_SCHEMA_VERSION = 1 as const

/**
 * Declarative description of an object to create. This is data only:
 * the LLM (or a human) never supplies instance ids, derived values, or code.
 * Type-specific fields live in the loosely typed bags; the per-type factory
 * validates and maps them onto domain state.
 */
export interface ObjectBlueprint {
  schemaVersion: typeof BLUEPRINT_SCHEMA_VERSION
  objectType: BuiltinObjectTypeId
  name: string
  description?: string
  parameters: Record<string, unknown>
  initialConditions?: Record<string, unknown>
  capabilities?: string[]
  presentation?: Record<string, unknown>
}

const KNOWN_BLUEPRINT_FIELDS = new Set([
  "schemaVersion",
  "objectType",
  "name",
  "description",
  "parameters",
  "initialConditions",
  "capabilities",
  "presentation",
])

/** Keys that smell like executable payloads; rejected anywhere in the blueprint. */
const FORBIDDEN_KEYS = new Set([
  "code",
  "script",
  "scripts",
  "eval",
  "function",
  "fn",
  "handler",
  "handlers",
  "onclick",
  "callback",
  "expression",
  "expr",
  "javascript",
  "js",
  "html",
])

/** Authoritative runtime fields that Forma owns; rejected at the top level. */
const FORBIDDEN_TOP_LEVEL = new Set([
  "id",
  "instanceid",
  "objectid",
  "state",
  "properties",
  "propertydefs",
  "behaviors",
  "kind",
])

const MAX_NAME_LENGTH = 80
const MAX_DESCRIPTION_LENGTH = 500
const MAX_DEPTH = 6

/**
 * Structural validation of an untrusted blueprint (e.g. LLM JSON).
 * Checks known fields, types, and the absence of executable-looking fields.
 * Per-type parameter/capability checks are done by the object factory.
 */
export function validateBlueprint(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = []

  if (!isRecord(input)) {
    return {
      ok: false,
      issues: [{ code: "not_object", path: "", message: "blueprint must be an object" }],
    }
  }

  for (const key of Object.keys(input)) {
    if (KNOWN_BLUEPRINT_FIELDS.has(key)) continue
    issues.push({
      code:
        FORBIDDEN_KEYS.has(key.toLowerCase()) || FORBIDDEN_TOP_LEVEL.has(key.toLowerCase())
          ? "forbidden_field"
          : "unknown_field",
      path: key,
      message: `unknown blueprint field "${key}"`,
      hint: "blueprints are declarative; instance ids, state and behaviors are produced by Forma",
    })
  }

  if (input.schemaVersion !== BLUEPRINT_SCHEMA_VERSION) {
    issues.push({
      code: "unsupported_schema",
      path: "schemaVersion",
      message: `expected ${BLUEPRINT_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
    })
  }

  if (!OBJECT_TYPE_IDS.includes(input.objectType as BuiltinObjectTypeId)) {
    issues.push({
      code: "unknown_type",
      path: "objectType",
      message: `unknown objectType ${String(input.objectType)}`,
      hint: `expected one of: ${OBJECT_TYPE_IDS.join(", ")}`,
    })
  }

  if (typeof input.name !== "string" || !input.name.trim()) {
    issues.push({ code: "missing_field", path: "name", message: "required non-empty string" })
  } else if (input.name.length > MAX_NAME_LENGTH) {
    issues.push({
      code: "out_of_range",
      path: "name",
      message: `name longer than ${MAX_NAME_LENGTH} characters`,
    })
  }

  if (input.description !== undefined) {
    if (typeof input.description !== "string") {
      issues.push({ code: "invalid_type", path: "description", message: "must be a string" })
    } else if (input.description.length > MAX_DESCRIPTION_LENGTH) {
      issues.push({
        code: "out_of_range",
        path: "description",
        message: `description longer than ${MAX_DESCRIPTION_LENGTH} characters`,
      })
    }
  }

  if (!isRecord(input.parameters)) {
    issues.push({ code: "invalid_type", path: "parameters", message: "must be an object" })
  } else {
    validateData(input.parameters, "parameters", issues, 0)
  }

  for (const key of ["initialConditions", "presentation"] as const) {
    const value = input[key]
    if (value === undefined) continue
    if (!isRecord(value)) {
      issues.push({ code: "invalid_type", path: key, message: "must be an object" })
    } else {
      validateData(value, key, issues, 0)
    }
  }

  if (input.capabilities !== undefined) {
    if (!Array.isArray(input.capabilities)) {
      issues.push({ code: "invalid_type", path: "capabilities", message: "must be an array" })
    } else {
      const seen = new Set<string>()
      input.capabilities.forEach((cap, index) => {
        const path = `capabilities[${index}]`
        if (typeof cap !== "string" || !cap) {
          issues.push({ code: "invalid_type", path, message: "must be a non-empty string" })
        } else if (seen.has(cap)) {
          issues.push({ code: "duplicate_key", path, message: `duplicate capability "${cap}"` })
        } else {
          seen.add(cap)
        }
      })
    }
  }

  return { ok: issues.length === 0, issues }
}

/** Plain JSON-like data only: no functions, NaN/Infinity, or executable-looking keys. */
function validateData(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  depth: number,
): void {
  if (depth > MAX_DEPTH) {
    issues.push({ code: "invalid_type", path, message: "nested too deeply" })
    return
  }
  if (value === null || typeof value === "string" || typeof value === "boolean") return
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      issues.push({ code: "non_finite", path, message: "number must be finite" })
    }
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateData(item, `${path}[${index}]`, issues, depth + 1))
    return
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key.toLowerCase())) {
        issues.push({
          code: "forbidden_field",
          path: `${path}.${key}`,
          message: `field "${key}" is not allowed in blueprints`,
          hint: "blueprints may not carry executable code or authoritative state",
        })
        continue
      }
      validateData(child, `${path}.${key}`, issues, depth + 1)
    }
    return
  }
  issues.push({
    code: "invalid_type",
    path,
    message: `unsupported value of type ${typeof value}`,
  })
}
