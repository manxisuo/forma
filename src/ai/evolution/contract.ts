import { isRecord, type ValidationIssue } from "@/core/object/validate"
import { stripMarkdownFences } from "../contracts/generation-response"

/**
 * What the model returns for an evolution request. The model never supplies `objectId`
 * or `baseRevision`: Forma stamps those onto the patch from the object it showed the model.
 */
export type EvolutionResponse =
  | {
      status: "success" | "partial"
      understanding: string
      plan: string[]
      patch: { summary: string; ops: unknown[] }
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
    }
  | { status: "unsupported"; reason: string; suggestions: string[] }
  | { status: "clarification"; question: string }

export type ParseEvolutionResult =
  { ok: true; value: EvolutionResponse } | { ok: false; issues: ValidationIssue[] }

export const EVOLUTION_RESPONSE_SHAPE = `{ "status": "success", "understanding": string, "plan": string[], "patch": { "summary": string, "ops": EvolutionOp[] }, "assumptions": string[], "warnings": string[] }
{ "status": "partial", "understanding": string, "plan": string[], "patch": { "summary": string, "ops": EvolutionOp[] }, "assumptions": string[], "warnings": string[], "unsupported": string[] }
{ "status": "unsupported", "reason": string, "suggestions": string[] }
{ "status": "clarification", "question": string }

understanding = one sentence restating what the user wants changed.
plan = short human-readable steps (what each op group does).
patch.summary = one-line summary of the whole change (shown in the version history).
Do NOT output objectId, baseRevision or schemaVersion; Forma adds them.`

const STATUSES = ["success", "partial", "unsupported", "clarification"]

function issue(code: ValidationIssue["code"], path: string, message: string): ValidationIssue {
  return { code, path, message }
}

function readStrings(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  required = false,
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

/** Parse and structurally validate a raw model evolution response (ops are validated later). */
export function parseEvolutionResponse(raw: string): ParseEvolutionResult {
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
  if (typeof status !== "string" || !STATUSES.includes(status)) {
    return {
      ok: false,
      issues: [
        issue(
          "invalid_type",
          "status",
          `status must be one of ${STATUSES.join(" | ")}, got ${JSON.stringify(status)}`,
        ),
      ],
    }
  }

  const issues: ValidationIssue[] = []
  if (status === "unsupported") {
    if (typeof parsed.reason !== "string" || !parsed.reason.trim()) {
      issues.push(issue("missing_field", "reason", "required non-empty string"))
    }
    const suggestions = readStrings(parsed, "suggestions", issues)
    if (issues.length) return { ok: false, issues }
    return {
      ok: true,
      value: { status: "unsupported", reason: parsed.reason as string, suggestions },
    }
  }
  if (status === "clarification") {
    if (typeof parsed.question !== "string" || !parsed.question.trim()) {
      return {
        ok: false,
        issues: [issue("missing_field", "question", "required non-empty string")],
      }
    }
    return { ok: true, value: { status: "clarification", question: parsed.question } }
  }

  const patch = parsed.patch
  if (!isRecord(patch)) {
    issues.push(issue("missing_field", "patch", "required object { summary, ops }"))
  } else {
    if (typeof patch.summary !== "string" || !patch.summary.trim()) {
      issues.push(issue("missing_field", "patch.summary", "required non-empty string"))
    }
    if (!Array.isArray(patch.ops) || patch.ops.length === 0) {
      issues.push(issue("missing_field", "patch.ops", "required non-empty array"))
    }
  }
  const plan = readStrings(parsed, "plan", issues)
  const assumptions = readStrings(parsed, "assumptions", issues)
  const warnings = readStrings(parsed, "warnings", issues)
  const unsupported = status === "partial" ? readStrings(parsed, "unsupported", issues, true) : []
  if (issues.length) return { ok: false, issues }
  const checked = patch as { summary: string; ops: unknown[] }
  return {
    ok: true,
    value: {
      status: status as "success" | "partial",
      understanding: typeof parsed.understanding === "string" ? parsed.understanding : "",
      plan,
      patch: { summary: checked.summary, ops: checked.ops },
      assumptions,
      warnings,
      unsupported,
    },
  }
}
