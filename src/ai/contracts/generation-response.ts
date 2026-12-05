import type { ObjectBlueprint } from "@/core/object/blueprint"
import { isRecord, type ValidationIssue } from "@/core/object/validate"

export type GenerationResponse =
  | { status: "success"; blueprint: ObjectBlueprint; assumptions: string[]; warnings: string[] }
  | { status: "unsupported"; reason: string; suggestions: string[] }
  | { status: "clarification"; question: string }
  | {
      status: "partial"
      blueprint: ObjectBlueprint
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
    }

export const GENERATION_STATUSES = ["success", "unsupported", "clarification", "partial"] as const

export type ParseGenerationResult =
  { ok: true; value: GenerationResponse } | { ok: false; issues: ValidationIssue[] }

/** Human/LLM readable description of the response shape, used in prompts. */
export const GENERATION_RESPONSE_SHAPE = `{ "status": "success", "blueprint": <ObjectBlueprint>, "assumptions": string[], "warnings": string[] }
{ "status": "partial", "blueprint": <ObjectBlueprint>, "assumptions": string[], "warnings": string[], "unsupported": string[] }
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
}`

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

  if (!isRecord(parsed.blueprint)) {
    issues.push(issue("missing_field", "blueprint", "required object"))
  }
  const assumptions = readStringArray(parsed, "assumptions", issues, false)
  const warnings = readStringArray(parsed, "warnings", issues, false)

  if (status === "partial") {
    const unsupported = readStringArray(parsed, "unsupported", issues, true)
    if (issues.length) return { ok: false, issues }
    return {
      ok: true,
      value: {
        status: "partial",
        blueprint: parsed.blueprint as unknown as ObjectBlueprint,
        assumptions,
        warnings,
        unsupported,
      },
    }
  }

  if (issues.length) return { ok: false, issues }
  return {
    ok: true,
    value: {
      status: "success",
      blueprint: parsed.blueprint as unknown as ObjectBlueprint,
      assumptions,
      warnings,
    },
  }
}
