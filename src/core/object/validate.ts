import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type PropertyDef,
  type PropertyValue,
} from "./descriptor"
import type { ObjectKind } from "./types"

export interface ValidationIssue {
  path: string
  message: string
}

export interface ValidationResult {
  ok: boolean
  issues: ValidationIssue[]
}

const KINDS: ObjectKind[] = ["geometry", "dynamics", "state-machine"]

/** Structural validation for descriptors before hydrate / patch apply. */
export function validateDescriptor(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = []

  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: "", message: "descriptor must be an object" }] }
  }

  if (input.schemaVersion !== OBJECT_SCHEMA_VERSION) {
    issues.push({
      path: "schemaVersion",
      message: `expected ${OBJECT_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
    })
  }

  requireString(input, "id", issues)
  requireString(input, "name", issues)
  requireString(input, "summary", issues)

  if (!KINDS.includes(input.kind as ObjectKind)) {
    issues.push({ path: "kind", message: `unknown kind ${String(input.kind)}` })
  }

  if (!isRecord(input.structure)) {
    issues.push({ path: "structure", message: "must be an object" })
  }
  if (!isRecord(input.state)) {
    issues.push({ path: "state", message: "must be an object" })
  }
  if (!isRecord(input.properties)) {
    issues.push({ path: "properties", message: "must be an object" })
  } else {
    for (const [key, value] of Object.entries(input.properties)) {
      if (!isPropertyValue(value)) {
        issues.push({ path: `properties.${key}`, message: "must be number | string | boolean" })
      }
    }
  }

  if (!Array.isArray(input.propertyDefs)) {
    issues.push({ path: "propertyDefs", message: "must be an array" })
  } else {
    input.propertyDefs.forEach((def, index) => validatePropertyDef(def, index, issues))
  }

  if (!Array.isArray(input.behaviors)) {
    issues.push({ path: "behaviors", message: "must be an array" })
  } else {
    input.behaviors.forEach((behavior, index) => {
      if (!isRecord(behavior)) {
        issues.push({ path: `behaviors[${index}]`, message: "must be an object" })
        return
      }
      if (typeof behavior.id !== "string" || !behavior.id) {
        issues.push({ path: `behaviors[${index}].id`, message: "required string" })
      }
      if (typeof behavior.label !== "string" || !behavior.label) {
        issues.push({ path: `behaviors[${index}].label`, message: "required string" })
      }
    })
  }

  if (issues.length === 0 && isRecord(input.properties) && Array.isArray(input.propertyDefs)) {
    const keys = new Set((input.propertyDefs as PropertyDef[]).map((d) => d.key))
    for (const key of Object.keys(input.properties)) {
      if (!keys.has(key)) {
        issues.push({
          path: `properties.${key}`,
          message: "no matching propertyDef",
        })
      }
    }
  }

  return { ok: issues.length === 0, issues }
}

export function assertValidDescriptor(input: unknown): asserts input is ObjectDescriptor {
  const result = validateDescriptor(input)
  if (!result.ok) {
    throw new Error(result.issues.map((i) => `${i.path}: ${i.message}`).join("; "))
  }
}

function validatePropertyDef(def: unknown, index: number, issues: ValidationIssue[]): void {
  if (!isRecord(def)) {
    issues.push({ path: `propertyDefs[${index}]`, message: "must be an object" })
    return
  }
  if (typeof def.key !== "string" || !def.key) {
    issues.push({ path: `propertyDefs[${index}].key`, message: "required string" })
  }
  if (typeof def.label !== "string" || !def.label) {
    issues.push({ path: `propertyDefs[${index}].label`, message: "required string" })
  }
  if (def.type !== "number" && def.type !== "string" && def.type !== "boolean") {
    issues.push({ path: `propertyDefs[${index}].type`, message: "invalid type" })
  }
}

function requireString(
  input: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
): void {
  if (typeof input[key] !== "string" || !(input[key] as string)) {
    issues.push({ path: key, message: "required string" })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isPropertyValue(value: unknown): value is PropertyValue {
  return typeof value === "number" || typeof value === "string" || typeof value === "boolean"
}
