import type { ObjectBlueprint } from "@/core/object/blueprint"
import {
  readEnumField,
  rejectUnknownKeys,
  type BuildStateResult,
} from "@/core/object/blueprint-fields"
import type { ValidationIssue } from "@/core/object/validate"
import { applyTcpPatch } from "./descriptor"
import { createTcpState, type TcpRuntimeState } from "./model"

export const TCP_SCENARIOS = ["blank", "client-handshake", "server-handshake"] as const
export type TcpScenario = (typeof TCP_SCENARIOS)[number]

/**
 * `blank` starts at CLOSED. Handshake scenarios run the same composite
 * behavior the descriptor exposes (clientHandshake / serverHandshake), so
 * history contains only transitions the domain actually produced.
 */
export function buildTcpFromBlueprint(
  blueprint: ObjectBlueprint,
  _capabilities: string[],
): BuildStateResult<TcpRuntimeState> {
  const issues: ValidationIssue[] = []
  rejectUnknownKeys(blueprint.parameters, ["scenario"], "parameters", issues)
  rejectUnknownKeys(blueprint.initialConditions, [], "initialConditions", issues)
  rejectUnknownKeys(blueprint.presentation, [], "presentation", issues)
  const scenario = readEnumField(
    blueprint.parameters,
    "scenario",
    TCP_SCENARIOS,
    "blank",
    "parameters",
    issues,
  )
  if (issues.length) return { ok: false, issues }

  const initial = createTcpState()
  if (scenario === "blank") {
    return {
      ok: true,
      state: initial,
      assumptions:
        blueprint.parameters.scenario === undefined ? ["scenario defaults to blank"] : [],
    }
  }

  const behaviorId = scenario === "client-handshake" ? "clientHandshake" : "serverHandshake"
  const result = applyTcpPatch(initial, { op: "invoke", behaviorId })
  if (!result.ok) {
    return {
      ok: false,
      issues: [{ code: "domain_invalid", path: "parameters.scenario", message: result.message }],
    }
  }
  return {
    ok: true,
    state: result.state,
    assumptions: [`scenario ${scenario}: ${behaviorId} applied from CLOSED to ESTABLISHED`],
  }
}
