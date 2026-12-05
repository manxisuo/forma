import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectPatch,
  type PatchResult,
} from "@/core/object/descriptor"
import { round } from "@/shared/lib/math"
import {
  createSpringState,
  resetSpring,
  setSpringParam,
  setSpringRunning,
  stepSpring,
  type SpringParams,
  type SpringState,
} from "./model"

const PROPERTY_DEFS = [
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

export function describeSpring(state: SpringState): ObjectDescriptor {
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: "spring-demo",
    name: "弹簧振子",
    kind: "dynamics",
    summary: "有阻尼的一维谐振子，固定步长积分驱动连续状态。",
    structure: {
      equilibrium: 0,
      params: { ...state.params },
    },
    propertyDefs: PROPERTY_DEFS,
    properties: {
      time: round(state.time, 2),
      x: round(state.x, 3),
      v: round(state.v, 3),
      a: round(state.a, 3),
      mass: round(state.params.mass, 2),
      k: round(state.params.k, 2),
      damping: round(state.params.damping, 2),
      running: state.running,
    },
    state: {
      time: state.time,
      x: state.x,
      v: state.v,
      params: { ...state.params },
      running: state.running,
      history: state.history.map((p) => ({ ...p })),
    },
    behaviors: [
      { id: "toggle", label: state.running ? "暂停" : "继续" },
      { id: "step", label: "单步", enabled: !state.running },
      { id: "reset", label: "重置" },
    ],
  }
}

export function hydrateSpring(descriptor: ObjectDescriptor): SpringState {
  const s = descriptor.state
  const params = (s.params as SpringParams | undefined) ?? {
    mass: Number(descriptor.properties.mass) || 1,
    k: Number(descriptor.properties.k) || 8,
    damping: Number(descriptor.properties.damping) || 0.4,
  }
  return createSpringState({
    time: typeof s.time === "number" ? s.time : 0,
    x: typeof s.x === "number" ? s.x : 1.2,
    v: typeof s.v === "number" ? s.v : 0,
    params,
    running: Boolean(s.running),
    history: Array.isArray(s.history) ? (s.history as Array<{ t: number; x: number }>) : undefined,
  })
}

export function applySpringPatch(state: SpringState, patch: ObjectPatch): PatchResult<SpringState> {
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
      return {
        ok: true,
        message: `${patch.key} = ${patch.value}`,
        state: setSpringParam(state, patch.key, patch.value),
      }
    }
    return {
      ok: false,
      message: `property ${patch.key} is not writable`,
      state,
    }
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
      state: resetSpring(state.params),
    }
  }

  return { ok: false, message: `unknown behavior ${patch.behaviorId}`, state }
}
