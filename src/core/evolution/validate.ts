import { OBJECT_ID_PATTERN } from "@/core/object/ids"
import { formatIssues, isRecord, type ValidationIssue } from "@/core/object/validate"
import {
  isEvolutionOpName,
  MAX_EVOLUTION_OPS,
  MAX_SUMMARY_LENGTH,
  OP_SPECS,
  type OpFieldKind,
} from "./op-specs"
import { EVOLUTION_SCHEMA_VERSION, type ObjectEvolutionPatch } from "./types"

export type PatchValidation =
  | { ok: true; patch: ObjectEvolutionPatch }
  | { ok: false; issues: ValidationIssue[]; message: string }

function fieldIssue(
  kind: OpFieldKind,
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  const bad = (message: string) => issues.push({ code: "invalid_type", path, message })
  switch (kind) {
    case "string":
      if (typeof value !== "string" || !value.trim()) bad("must be a non-empty string")
      break
    case "value":
      if (!["number", "string", "boolean"].includes(typeof value)) {
        bad("must be a number, string or boolean")
      } else if (typeof value === "number" && !Number.isFinite(value)) {
        issues.push({ code: "non_finite", path, message: "number must be finite" })
      }
      break
    case "object":
      if (!isRecord(value)) bad("must be an object")
      break
    case "path":
      if (!Array.isArray(value) || value.some((i) => !Number.isInteger(i) || i < 0)) {
        bad("must be an array of non-negative integers")
      }
      break
    case "index":
      if (!Number.isInteger(value) || (value as number) < 0) bad("must be a non-negative integer")
      break
  }
}

/**
 * Structural validation of an untrusted evolution patch (shape only). Semantic checks
 * (targets exist, references stay valid, the resulting object validates) happen while the
 * ops are applied to a clone.
 */
export function validateEvolutionPatch(input: unknown): PatchValidation {
  const issues: ValidationIssue[] = []
  const fail = (): PatchValidation => ({ ok: false, issues, message: formatIssues(issues) })

  if (!isRecord(input)) {
    issues.push({ code: "not_object", path: "patch", message: "patch must be an object" })
    return fail()
  }
  if (input.schemaVersion !== EVOLUTION_SCHEMA_VERSION) {
    issues.push({
      code: "unsupported_schema",
      path: "patch.schemaVersion",
      message: `schemaVersion must be ${EVOLUTION_SCHEMA_VERSION}`,
    })
  }
  if (typeof input.objectId !== "string" || !OBJECT_ID_PATTERN.test(input.objectId)) {
    issues.push({ code: "invalid_id", path: "patch.objectId", message: "invalid object id" })
  }
  if (!Number.isInteger(input.baseRevision) || (input.baseRevision as number) < 1) {
    issues.push({
      code: "invalid_type",
      path: "patch.baseRevision",
      message: "baseRevision must be an integer >= 1",
    })
  }
  if (typeof input.summary !== "string" || !input.summary.trim()) {
    issues.push({
      code: "missing_field",
      path: "patch.summary",
      message: "required non-empty string",
    })
  } else if (input.summary.length > MAX_SUMMARY_LENGTH) {
    issues.push({
      code: "limit_exceeded",
      path: "patch.summary",
      message: `longer than ${MAX_SUMMARY_LENGTH} characters`,
    })
  }
  for (const key of Object.keys(input)) {
    if (!["schemaVersion", "objectId", "baseRevision", "summary", "ops"].includes(key)) {
      issues.push({ code: "unknown_field", path: `patch.${key}`, message: "unknown field" })
    }
  }

  const ops = input.ops
  if (!Array.isArray(ops) || ops.length === 0) {
    issues.push({
      code: "missing_field",
      path: "patch.ops",
      message: "ops must be a non-empty array",
    })
    return fail()
  }
  if (ops.length > MAX_EVOLUTION_OPS) {
    issues.push({
      code: "limit_exceeded",
      path: "patch.ops",
      message: `at most ${MAX_EVOLUTION_OPS} ops per patch`,
    })
    return fail()
  }

  ops.forEach((raw, index) => {
    const base = `patch.ops[${index}]`
    if (!isRecord(raw)) {
      issues.push({ code: "not_object", path: base, message: "op must be an object" })
      return
    }
    if (!isEvolutionOpName(raw.op)) {
      issues.push({
        code: "unknown_field",
        path: `${base}.op`,
        message: `unknown op ${JSON.stringify(raw.op)}`,
      })
      return
    }
    const spec = OP_SPECS[raw.op]
    for (const key of Object.keys(raw)) {
      if (key !== "op" && !(key in spec.fields)) {
        issues.push({ code: "unknown_field", path: `${base}.${key}`, message: "unknown field" })
      }
    }
    for (const [key, field] of Object.entries(spec.fields)) {
      const value = raw[key]
      if (value === undefined) {
        if (field.required) {
          issues.push({
            code: "missing_field",
            path: `${base}.${key}`,
            message: `required (${field.doc})`,
          })
        }
        continue
      }
      fieldIssue(field.kind, value, `${base}.${key}`, issues)
    }
  })

  if (issues.length) return fail()
  return { ok: true, patch: input as unknown as ObjectEvolutionPatch }
}
