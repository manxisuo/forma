import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import type { ObjectBlueprint } from "@/core/object/blueprint"
import { isRecord, type ValidationIssue } from "@/core/object/validate"

/**
 * `target` selects what the model produced. Omitted or "existing" = a blueprint for a built-in
 * object type (the Phase 2 shape, still accepted unchanged); "declarative" = a
 * DeclarativeObjectDefinition interpreted by the shared declarative runtime.
 */
export type GenerationTarget = "existing" | "declarative"
export const GENERATION_TARGETS: readonly GenerationTarget[] = ["existing", "declarative"]

export type GenerationResponse =
  | {
      status: "success"
      target?: "existing"
      blueprint: ObjectBlueprint
      assumptions: string[]
      warnings: string[]
    }
  | {
      status: "success"
      target: "declarative"
      definition: DeclarativeObjectDefinition
      assumptions: string[]
      warnings: string[]
    }
  | { status: "unsupported"; reason: string; suggestions: string[] }
  | { status: "clarification"; question: string }
  | {
      status: "partial"
      target?: "existing"
      blueprint: ObjectBlueprint
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
    }
  | {
      status: "partial"
      target: "declarative"
      definition: DeclarativeObjectDefinition
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
    }

export const GENERATION_STATUSES = ["success", "unsupported", "clarification", "partial"] as const

export type ParseGenerationResult =
  { ok: true; value: GenerationResponse } | { ok: false; issues: ValidationIssue[] }

/** Human/LLM readable description of the response shape, used in prompts. */
export const GENERATION_RESPONSE_SHAPE = `{ "status": "success", "blueprint": <ObjectBlueprint>, "assumptions": string[], "warnings": string[] }   // built-in type ("target": "existing" is implied)
{ "status": "partial", "blueprint": <ObjectBlueprint>, "assumptions": string[], "warnings": string[], "unsupported": string[] }
{ "status": "success", "target": "declarative", "definition": <DeclarativeObjectDefinition>, "assumptions": string[], "warnings": string[] }
{ "status": "partial", "target": "declarative", "definition": <DeclarativeObjectDefinition>, "assumptions": string[], "warnings": string[], "unsupported": string[] }
{ "status": "unsupported", "reason": string, "suggestions": string[] }
{ "status": "clarification", "question": string }

ObjectBlueprint = {
  "schemaVersion": 1,
  "objectType": "triangle" | "spring-oscillator" | "tcp-state-machine",
  "name": string,
  "description"?: string,
  "parameters": { ... },
  "initialConditions"?: { ... },
  "capabilities"?: string[],
  "presentation"?: { ... }
}

DeclarativeObjectDefinition: see the "declarative objects" section of the capability catalog.`

/** Strip ```json fences and surrounding prose-free whitespace. */
export function stripMarkdownFences(raw: string): string {
  const text = raw.trim()
  const fenced = text.match(/^```(?:json|JSON)?\s*\n?([\s\S]*?)\n?```$/)
  if (fenced) return fenced[1].trim()
  const embedded = text.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/)
  if (embedded && !text.startsWith("{")) return embedded[1].trim()
  return text
}

function issue(code: ValidationIssue["code"], path: string, message: string): ValidationIssue {
  return { code, path, message }
}

function readStringArray(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  required: boolean,
): string[] {
  const value = source[key]
  if (value === undefined) {
    if (required) issues.push(issue("missing_field", key, "required array of strings"))
    return []
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    issues.push(issue("invalid_type", key, "must be an array of strings"))
    return []
  }
  return value as string[]
}

/**
 * Parse and structurally validate a raw model response. Blueprint contents are
 * NOT deeply validated here (validateBlueprint / the factory do that).
 * Missing `assumptions` / `warnings` default to [] so a terse model still works.
 */
export function parseGenerationResponse(raw: string): ParseGenerationResult {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, issues: [issue("not_object", "", "response is empty")] }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(stripMarkdownFences(raw))
  } catch (error) {
    return {
      ok: false,
      issues: [
        issue(
          "invalid_type",
          "",
          `response is not valid JSON: ${error instanceof Error ? error.message : "parse error"}`,
        ),
      ],
    }
  }

  if (!isRecord(parsed)) {
    return { ok: false, issues: [issue("not_object", "", "response must be a JSON object")] }
  }

  const status = parsed.status
  if (typeof status !== "string" || !(GENERATION_STATUSES as readonly string[]).includes(status)) {
    return {
      ok: false,
      issues: [
        issue(
          "invalid_type",
          "status",
          `status must be one of ${GENERATION_STATUSES.join(" | ")}, got ${JSON.stringify(status)}`,
        ),
      ],
    }
  }

  const issues: ValidationIssue[] = []

  if (status === "unsupported") {
    if (typeof parsed.reason !== "string" || !parsed.reason.trim()) {
      issues.push(issue("missing_field", "reason", "required non-empty string"))
    }
    const suggestions = readStringArray(parsed, "suggestions", issues, false)
    if (issues.length) return { ok: false, issues }
    return {
      ok: true,
      value: { status: "unsupported", reason: parsed.reason as string, suggestions },
    }
  }

  if (status === "clarification") {
    if (typeof parsed.question !== "string" || !parsed.question.trim()) {
      issues.push(issue("missing_field", "question", "required non-empty string"))
      return { ok: false, issues }
    }
    return { ok: true, value: { status: "clarification", question: parsed.question } }
  }

  const target = parsed.target
  if (target !== undefined && !(GENERATION_TARGETS as readonly unknown[]).includes(target)) {
    issues.push(
      issue(
        "invalid_type",
        "target",
        `target must be one of ${GENERATION_TARGETS.join(" | ")} (or omitted), got ${JSON.stringify(target)}`,
      ),
    )
    return { ok: false, issues }
  }
  const declarative = target === "declarative"

  // Contents of blueprint / definition are validated later (validateBlueprint / validateDefinition).
  if (declarative) {
    if (!isRecord(parsed.definition)) {
      issues.push(issue("missing_field", "definition", 'required object for target "declarative"'))
    }
  } else if (!isRecord(parsed.blueprint)) {
    issues.push(issue("missing_field", "blueprint", "required object"))
  }
  const assumptions = readStringArray(parsed, "assumptions", issues, false)
  const warnings = readStringArray(parsed, "warnings", issues, false)
  const unsupported =
    status === "partial" ? readStringArray(parsed, "unsupported", issues, true) : []
  if (issues.length) return { ok: false, issues }

  const payload = declarative
    ? {
        target: "declarative" as const,
        definition: parsed.definition as unknown as DeclarativeObjectDefinition,
      }
    : { blueprint: parsed.blueprint as unknown as ObjectBlueprint }

  if (status === "partial") {
    return {
      ok: true,
      value: { status: "partial", ...payload, assumptions, warnings, unsupported },
    } as ParseGenerationResult
  }
  return {
    ok: true,
    value: { status: "success", ...payload, assumptions, warnings },
  } as ParseGenerationResult
}
