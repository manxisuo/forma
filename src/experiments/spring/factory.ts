import type { ObjectBlueprint } from "@/core/object/blueprint"
import {
  readBooleanField,
  readNumberField,
  rejectUnknownKeys,
  type BuildStateResult,
  type NumberFieldSpec,
} from "@/core/object/blueprint-fields"
import type { ValidationIssue } from "@/core/object/validate"
import { PARAM_RANGES } from "./descriptor"
import { createSpringState, type SpringState } from "./model"

export const SPRING_MASS_SPEC: NumberFieldSpec = {
  key: "mass",
  default: 1,
  min: PARAM_RANGES.mass[0],
  max: PARAM_RANGES.mass[1],
}
export const SPRING_STIFFNESS_SPEC: NumberFieldSpec = {
  key: "stiffness",
  aliases: ["k"],
  default: 8,
  min: PARAM_RANGES.k[0],
  max: PARAM_RANGES.k[1],
}
export const SPRING_DAMPING_SPEC: NumberFieldSpec = {
  key: "damping",
  default: 0.4,
  min: PARAM_RANGES.damping[0],
  max: PARAM_RANGES.damping[1],
}
/** Visible/charted range of the demo canvas, in metres from equilibrium. */
export const SPRING_POSITION_SPEC: NumberFieldSpec = {
  key: "position",
  aliases: ["x"],
  default: 1.2,
  min: -2,
  max: 2,
}
export const SPRING_VELOCITY_SPEC: NumberFieldSpec = {
  key: "velocity",
  aliases: ["v"],
  default: 0,
  min: -6,
  max: 6,
}

/**
 * Map a (structurally valid) spring blueprint onto SpringState.
 * Out-of-range values are rejected (same policy as patches), never clamped.
 * `presentation.showChart` is validated but not persisted: the chart is
 * currently always rendered by SpringExperiment and is not part of SpringState.
 */
export function buildSpringFromBlueprint(
  blueprint: ObjectBlueprint,
  capabilities: string[],
): BuildStateResult<SpringState> {
  const issues: ValidationIssue[] = []
  const assumptions: string[] = []

  rejectUnknownKeys(
    blueprint.parameters,
    ["mass", "stiffness", "k", "damping"],
    "parameters",
    issues,
  )
  rejectUnknownKeys(
    blueprint.initialConditions,
    ["position", "x", "velocity", "v"],
    "initialConditions",
    issues,
  )
  rejectUnknownKeys(blueprint.presentation, ["showChart"], "presentation", issues)

  const mass = readNumberField(blueprint.parameters, SPRING_MASS_SPEC, "parameters", issues)
  const k = readNumberField(blueprint.parameters, SPRING_STIFFNESS_SPEC, "parameters", issues)
  const damping = readNumberField(blueprint.parameters, SPRING_DAMPING_SPEC, "parameters", issues)
  const x = readNumberField(
    blueprint.initialConditions,
    SPRING_POSITION_SPEC,
    "initialConditions",
    issues,
  )
  const v = readNumberField(
    blueprint.initialConditions,
    SPRING_VELOCITY_SPEC,
    "initialConditions",
    issues,
  )
  readBooleanField(blueprint.presentation, "showChart", true, "presentation", issues)

  if (issues.length) return { ok: false, issues }

  for (const [spec, bag] of [
    [SPRING_MASS_SPEC, blueprint.parameters],
    [SPRING_STIFFNESS_SPEC, blueprint.parameters],
    [SPRING_DAMPING_SPEC, blueprint.parameters],
  ] as const) {
    const given = [spec.key, ...(spec.aliases ?? [])].some((name) => bag[name] !== undefined)
    if (!given) assumptions.push(`${spec.key} not specified; using default ${spec.default}`)
  }
  if (
    blueprint.initialConditions?.position === undefined &&
    blueprint.initialConditions?.x === undefined
  ) {
    assumptions.push(
      `initial position not specified; using default ${SPRING_POSITION_SPEC.default}`,
    )
  }
  assumptions.push("simulation starts paused (running: false)")
  if (blueprint.presentation?.showChart !== undefined) {
    assumptions.push("presentation.showChart is not persisted yet; the chart is always shown")
  }
  assumptions.push("reset restores the initial position and velocity this object was created with")

  const state = createSpringState({
    x,
    v,
    params: { mass, k, damping },
    running: false,
    showEnergy: capabilities.includes("mechanical-energy"),
    history: [{ t: 0, x }],
  })
  return { ok: true, state, assumptions }
}
