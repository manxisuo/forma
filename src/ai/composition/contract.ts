import { isRecord, type ValidationIssue } from "@/core/object/validate"
import { stripMarkdownFences } from "../contracts/generation-response"
import type { CompositionPlan } from "./types"

/**
 * Planner LLM response. Forma never trusts a raw CompositeObjectDefinition from the model
 * as the sole artifact — the plan is materialized and validated locally.
 */
export type CompositionPlannerResponse =
  | {
      status: "success" | "partial"
      understanding: string
      plan: CompositionPlan
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
    }
  | { status: "unsupported"; reason: string; suggestions: string[] }
  | { status: "clarification"; question: string }

export type ParsePlannerResult =
  | { ok: true; value: CompositionPlannerResponse }
  | { ok: false; issues: ValidationIssue[] }

export const COMPOSITION_PLANNER_RESPONSE_SHAPE = `{ "status": "success", "understanding": string, "plan": CompositionPlan, "assumptions": string[], "warnings": string[] }
{ "status": "partial", "understanding": string, "plan": CompositionPlan, "assumptions": string[], "warnings": string[], "unsupported": string[] }
{ "status": "unsupported", "reason": string, "suggestions": string[] }
{ "status": "clarification", "question": string }

CompositionPlan = {
  "planId": string,          // temporary id; Forma may reassign
  "name": string,
  "description": string,
  "objects": PlannedObject[],
  "connections": PlannedConnection[],
  "assumptions": string[],
  "warnings": string[],
  "unsupported": string[]
}

PlannedObject = {
  "plannedId": string,       // local id referenced by connections
  "name": string,
  "description": string,
  "objectType": string,      // role label, e.g. "temperature-sensor"
  "source": "reuse" | "generate",
  "reuseRef"?: string,       // catalog template id when source=reuse
  "generationSpec"?: { "request": string },  // NL brief when source=generate
  "parameterOverrides"?: { [parameterKey: string]: string | number | boolean },
  "ports": PlannedPort[],
  "requiredCapabilities": string[]
}

When reusing a template but the user specified concrete parameter values (e.g. open fan above 40℃ / close below 20℃),
set parameterOverrides on that PlannedObject, e.g.
{ "highThreshold": 40, "lowThreshold": 20 }
Do NOT leave template defaults when the user gave different numbers.

PlannedPort = {
  "id": string,
  "name": string,
  "direction": "input" | "output",
  "dataType": "number" | "string" | "boolean" | "event",
  "kind"?: "data" | "event" | "control",
  "bind": PortBind
}

PortBind = { "kind": "currentState" } | { "kind": "running" }
  | { "kind": "parameter"|"computed"|"variable", "key": string }
  | { "kind": "force-state" } | { "kind": "state-changed" }
  | { "kind": "accept-event", "event": string }

PlannedConnection = {
  "plannedId": string,
  "type": "data" | "event" | "control",
  "sourceObjectId": string,  // plannedId
  "sourcePort": string,
  "targetObjectId": string,
  "targetPort": string,
  "description"?: string,
  "rules"?: ControlRule[],   // required for control — exact shape below
  "eventMap"?: EventMapRule[]
}

ControlRule (EXACT shape — do not invent alternate fields):
{ "when": { "equals": "on" }, "then": { "kind": "force-state", "state": "on" } }
{ "when": { "equals": "off" }, "then": { "kind": "force-state", "state": "off" } }
{ "when": { "equals": "red" }, "then": { "kind": "set-running", "running": true } }
{ "when": { "equals": true }, "then": { "kind": "release" } }

then.kind MUST be one of: "force-state" | "set-running" | "release".
when.equals MUST be a string, number, or boolean (not an object).
WRONG examples (rejected): { "then": { "force-state": "on" } }, { "when": "on", "then": "on" }, missing "kind".

EventMapRule = { "when": { "equals": "green" }, "dispatch": "go" }

Prefer source="reuse" with reuseRef from the catalog whenever a template fits.
Put hysteresis / thresholds inside controller objects; connections only wire ports.
Do NOT invent built-in physics adapters as composition children (declarative only).
Do NOT output instance ids, runtime state, or executable code.`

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

/** Parse planner JSON (plan contents validated separately by validateCompositionPlan). */
export function parseCompositionPlannerResponse(raw: string): ParsePlannerResult {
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
      issues.push(issue("missing_field", "question", "required non-empty string"))
    }
    if (issues.length) return { ok: false, issues }
    return { ok: true, value: { status: "clarification", question: parsed.question as string } }
  }

  if (typeof parsed.understanding !== "string") {
    issues.push(issue("invalid_type", "understanding", "must be a string"))
  }
  if (!isRecord(parsed.plan)) {
    issues.push(issue("missing_field", "plan", "required object"))
  }
  const assumptions = readStrings(parsed, "assumptions", issues)
  const warnings = readStrings(parsed, "warnings", issues)
  const unsupported =
    status === "partial" ? readStrings(parsed, "unsupported", issues) : readStrings(parsed, "unsupported", issues)

  if (issues.length) return { ok: false, issues }

  const planStatus = status as "success" | "partial"
  return {
    ok: true,
    value: {
      status: planStatus,
      understanding: (parsed.understanding as string) ?? "",
      plan: parsed.plan as CompositionPlan,
      assumptions,
      warnings,
      unsupported,
    },
  }
}
