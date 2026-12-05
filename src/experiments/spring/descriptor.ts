import { assertProjectionAgreement } from "@/core/object/authority"
import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectIdentity,
  type ObjectPatch,
  type PatchResult,
  type PropertyDef,
} from "@/core/object/descriptor"
import { validatePatch } from "@/core/object/patch"
import {
  formatIssues,
  isFiniteNumber,
  isRecord,
  type ValidationIssue,
  type ValidationResult,
} from "@/core/object/validate"
import { round } from "@/shared/lib/math"
import {
  createSpringState,
  kineticEnergy,
  mechanicalEnergy,
  potentialEnergy,
  resetSpring,
  setSpringParam,
  setSpringRunning,
  stepSpring,
  type SpringParams,
  type SpringState,
} from "./model"

/** Derived, read-only; only exposed when state.showEnergy is true. */
export const SPRING_ENERGY_PROPERTY_DEFS: PropertyDef[] = [
  { key: "kineticEnergy", label: "动能 Ek", type: "number", unit: "J" },
  { key: "potentialEnergy", label: "势能 Ep", type: "number", unit: "J" },
  { key: "mechanicalEnergy", label: "机械能 E", type: "number", unit: "J" },
]

const ENERGY_KEYS = SPRING_ENERGY_PROPERTY_DEFS.map((def) => def.key)

export const SPRING_PROPERTY_DEFS = [
  { key: "time", label: "时间 t", type: "number" as const, unit: "s" },
  { key: "x", label: "位移 x", type: "number" as const, unit: "m" },
  { key: "v", label: "速度 v", type: "number" as const, unit: "m/s" },
  { key: "a", label: "加速度 a", type: "number" as const, unit: "m/s²" },
  {
    key: "mass",
    label: "质量 m",
    type: "number" as const,
    unit: "kg",
    writable: true,
    min: 0.2,
    max: 5,
    step: 0.1,
  },
  {
    key: "k",
    label: "劲度 k",
    type: "number" as const,
    unit: "N/m",
    writable: true,
    min: 1,
    max: 30,
    step: 0.5,
  },
  {
    key: "damping",
    label: "阻尼 c",
    type: "number" as const,
    unit: "N·s/m",
    writable: true,
    min: 0,
    max: 4,
    step: 0.05,
  },
  { key: "running", label: "运行中", type: "boolean" as const, writable: true },
]

export const PARAM_RANGES: Record<keyof SpringParams, [number, number]> = {
  mass: [0.2, 5],
  k: [1, 30],
  damping: [0, 4],
}

export const SPRING_DEMO_IDENTITY = {
  id: "spring-demo",
  name: "弹簧振子",
  summary: "有阻尼的一维谐振子，固定步长积分驱动连续状态。",
}

export function describeSpring(state: SpringState, identity?: ObjectIdentity): ObjectDescriptor {
  const energyProps: Record<string, number> = state.showEnergy
    ? {
        kineticEnergy: round(kineticEnergy(state), 3),
        potentialEnergy: round(potentialEnergy(state), 3),
        mechanicalEnergy: round(mechanicalEnergy(state), 3),
      }
    : {}
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: identity?.id ?? SPRING_DEMO_IDENTITY.id,
    objectType: "spring-oscillator",
    name: identity?.name ?? SPRING_DEMO_IDENTITY.name,
    kind: "dynamics",
    summary: identity?.summary ?? SPRING_DEMO_IDENTITY.summary,
    structure: {
      equilibrium: 0,
      params: { ...state.params },
    },
    propertyDefs: state.showEnergy
      ? [...SPRING_PROPERTY_DEFS, ...SPRING_ENERGY_PROPERTY_DEFS]
      : SPRING_PROPERTY_DEFS,
    properties: {
      time: round(state.time, 2),
      x: round(state.x, 3),
      v: round(state.v, 3),
      a: round(state.a, 3),
      mass: round(state.params.mass, 2),
      k: round(state.params.k, 2),
      damping: round(state.params.damping, 2),
      running: state.running,
      ...energyProps,
    },
    state: {
      time: state.time,
      x: state.x,
      v: state.v,
      ...(state.initialX !== undefined ? { initialX: state.initialX } : {}),
      ...(state.initialV !== undefined ? { initialV: state.initialV } : {}),
      params: { ...state.params },
      running: state.running,
      showEnergy: state.showEnergy,
      history: state.history.map((p) => ({ ...p })),
    },
    behaviors: [
      { id: "toggle", label: state.running ? "暂停" : "继续" },
      { id: "step", label: "单步", enabled: !state.running },
      { id: "reset", label: "重置" },
    ],
  }
}

export function validateSpringDomain(descriptor: ObjectDescriptor): ValidationResult {
  const issues: ValidationIssue[] = []
  const s = descriptor.state

  requireFinite(s.time, "state.time", issues)
  requireFinite(s.x, "state.x", issues)
  requireFinite(s.v, "state.v", issues)
  if (typeof s.running !== "boolean") {
    issues.push({
      code: "invalid_type",
      path: "state.running",
      message: "running must be boolean",
    })
  }

  if (s.showEnergy !== undefined && typeof s.showEnergy !== "boolean") {
    issues.push({
      code: "invalid_type",
      path: "state.showEnergy",
      message: "showEnergy must be boolean",
    })
  }

  if (!isRecord(s.params)) {
    issues.push({
      code: "invalid_type",
      path: "state.params",
      message: "params must be an object",
      hint: "state.params is authoritative; properties.mass/k/damping are projections",
    })
  } else {
    for (const key of ["mass", "k", "damping"] as const) {
      const value = s.params[key]
      const path = `state.params.${key}`
      if (!isFiniteNumber(value)) {
        issues.push({ code: "non_finite", path, message: `${key} must be a finite number` })
        continue
      }
      const [min, max] = PARAM_RANGES[key]
      if (value < min || value > max) {
        issues.push({
          code: "out_of_range",
          path,
          message: `${key}=${value} outside [${min}, ${max}]`,
        })
      }
    }
  }

  if (s.history !== undefined) {
    if (!Array.isArray(s.history)) {
      issues.push({
        code: "invalid_type",
        path: "state.history",
        message: "history must be an array",
      })
    } else {
      s.history.forEach((point, index) => {
        if (!isRecord(point) || !isFiniteNumber(point.t) || !isFiniteNumber(point.x)) {
          issues.push({
            code: "invalid_state",
            path: `state.history[${index}]`,
            message: "history points require finite t and x",
          })
        }
      })
    }
  }

  if (issues.length) return { ok: false, issues }

  const candidate = materializeSpring(descriptor)
  const projected = describeSpring(candidate)
  const energyConflicts: ValidationIssue[] = []
  for (const key of ENERGY_KEYS) {
    const present = key in descriptor.properties
    if (present !== candidate.showEnergy) {
      energyConflicts.push({
        code: "authority_conflict",
        path: `properties.${key}`,
        message: candidate.showEnergy
          ? `state.showEnergy is true but properties.${key} is missing`
          : `properties.${key} present but state.showEnergy is false`,
        hint: "energy projections follow state.showEnergy",
      })
    }
  }
  if (energyConflicts.length) return { ok: false, issues: energyConflicts }
  return assertProjectionAgreement({
    projected,
    incomingProperties: descriptor.properties,
    authoritativeKeys: ["mass", "k", "damping", "running", "time", "x", "v"],
    derivedNumberKeys: ["a", ...(candidate.showEnergy ? ENERGY_KEYS : [])],
    epsilon: 0.05,
  })
}

export function materializeSpring(descriptor: ObjectDescriptor): SpringState {
  const s = descriptor.state
  const params = s.params as SpringParams
  return createSpringState({
    time: s.time as number,
    x: s.x as number,
    v: s.v as number,
    initialX: isFiniteNumber(s.initialX) ? s.initialX : undefined,
    initialV: isFiniteNumber(s.initialV) ? s.initialV : undefined,
    params: { ...params },
    running: s.running as boolean,
    showEnergy: s.showEnergy === true,
    history: Array.isArray(s.history)
      ? (s.history as Array<{ t: number; x: number }>).map((p) => ({ ...p }))
      : undefined,
  })
}

export function hydrateSpring(descriptor: ObjectDescriptor): SpringState {
  const domain = validateSpringDomain(descriptor)
  if (!domain.ok) {
    throw new Error(formatIssues(domain.issues))
  }
  return materializeSpring(descriptor)
}

export function applySpringPatch(state: SpringState, patch: ObjectPatch): PatchResult<SpringState> {
  const current = describeSpring(state)
  const gate = validatePatch(current, patch)
  if (!gate.ok) {
    return { ok: false, message: gate.message, state }
  }

  if (patch.op === "setProperty") {
    if (patch.key === "running" && typeof patch.value === "boolean") {
      return {
        ok: true,
        message: `running = ${patch.value}`,
        state: setSpringRunning(state, patch.value),
      }
    }
    if (
      (patch.key === "mass" || patch.key === "k" || patch.key === "damping") &&
      typeof patch.value === "number"
    ) {
      // Reject out-of-range instead of clamping so patch failures leave state unchanged.
      const [min, max] = PARAM_RANGES[patch.key]
      if (patch.value < min || patch.value > max) {
        return {
          ok: false,
          message: `${patch.key}=${patch.value} outside [${min}, ${max}]`,
          state,
        }
      }
      return {
        ok: true,
        message: `${patch.key} = ${patch.value}`,
        state: setSpringParam(state, patch.key, patch.value),
      }
    }
    return { ok: false, message: `property ${patch.key} is not writable`, state }
  }

  if (patch.behaviorId === "toggle") {
    return {
      ok: true,
      message: state.running ? "paused" : "resumed",
      state: setSpringRunning(state, !state.running),
    }
  }
  if (patch.behaviorId === "step") {
    const paused = setSpringRunning(state, false)
    return {
      ok: true,
      message: "step",
      state: stepSpring(paused, 1 / 60),
    }
  }
  if (patch.behaviorId === "reset") {
    return {
      ok: true,
      message: "reset",
      state: resetSpring(state.params, {
        showEnergy: state.showEnergy,
        x: state.initialX,
        v: state.initialV,
      }),
    }
  }

  return { ok: false, message: `unknown behavior ${patch.behaviorId}`, state }
}

function requireFinite(value: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isFiniteNumber(value)) {
    issues.push({
      code: "non_finite",
      path,
      message: "must be a finite number",
    })
  }
}
