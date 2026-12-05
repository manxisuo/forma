import type { ObjectDescriptor, ObjectPatch, PropertyDef, PropertyValue } from "./descriptor"
import { formatIssues, validatePropertyValue, type ValidationIssue } from "./validate"

export interface PatchValidation {
  ok: boolean
  issues: ValidationIssue[]
  message: string
}

/** Validate a patch against the current descriptor contract before domain apply. */
export function validatePatch(descriptor: ObjectDescriptor, patch: ObjectPatch): PatchValidation {
  const issues: ValidationIssue[] = []

  if (patch.op === "setProperty") {
    const def = descriptor.propertyDefs.find((item) => item.key === patch.key)
    if (!def) {
      issues.push({
        code: "missing_field",
        path: `patch.key`,
        message: `unknown property "${patch.key}"`,
      })
    } else if (!def.writable) {
      issues.push({
        code: "invalid_type",
        path: `properties.${patch.key}`,
        message: `property "${patch.key}" is read-only`,
        hint: "only writable propertyDefs accept setProperty patches",
      })
    } else {
      validatePropertyValue(def, patch.value, `properties.${patch.key}`, issues)
    }
  } else {
    const behavior = descriptor.behaviors.find((item) => item.id === patch.behaviorId)
    if (!behavior) {
      issues.push({
        code: "missing_field",
        path: "patch.behaviorId",
        message: `unknown behavior "${patch.behaviorId}"`,
      })
    } else if (behavior.enabled === false) {
      issues.push({
        code: "domain_invalid",
        path: `behaviors.${patch.behaviorId}`,
        message: `behavior "${patch.behaviorId}" is currently disabled`,
      })
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    message: issues.length ? formatIssues(issues) : "ok",
  }
}

export function findWritableDef(propertyDefs: PropertyDef[], key: string): PropertyDef | undefined {
  return propertyDefs.find((def) => def.key === key && def.writable)
}

export function asFiniteNumber(value: PropertyValue): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}
