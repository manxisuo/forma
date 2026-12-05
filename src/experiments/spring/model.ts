import type { InteractiveObject, PropertyRow } from "@/core/object/types"
import { springAcceleration, stepDampedSpring } from "@/core/simulation/integrator"
import { clamp, round } from "@/shared/lib/math"
import { fmt } from "@/shared/lib/format"

export interface SpringParams {
  mass: number
  k: number
  damping: number
}

export interface SpringStructure {
  equilibrium: number
  params: SpringParams
}

export interface SpringState {
  time: number
  x: number
  v: number
  a: number
  /** Initial displacement/velocity remembered so reset returns to the created state. */
  initialX?: number
  initialV?: number
  params: SpringParams
  running: boolean
  /** When true, descriptors expose derived kinetic/potential/mechanical energy. */
  showEnergy: boolean
  history: Array<{ t: number; x: number }>
}

export type SpringSnapshot = InteractiveObject<SpringStructure, SpringState>

const DEFAULT_PARAMS: SpringParams = {
  mass: 1,
  k: 8,
  damping: 0.4,
}

const HISTORY_WINDOW = 8
const HISTORY_CAPACITY = 240

export function createSpringState(overrides: Partial<SpringState> = {}): SpringState {
  const params = { ...DEFAULT_PARAMS, ...overrides.params }
  const x = overrides.x ?? 1.2
  const v = overrides.v ?? 0
  const a = springAcceleration({ x, v }, params)
  return {
    time: overrides.time ?? 0,
    x,
    v,
    a,
    initialX: overrides.initialX ?? x,
    initialV: overrides.initialV ?? v,
    params,
    running: overrides.running ?? false,
    showEnergy: overrides.showEnergy ?? false,
    history: overrides.history ?? [{ t: 0, x }],
  }
}

export function resetSpring(
  params?: Partial<SpringParams>,
  options: { showEnergy?: boolean; x?: number; v?: number } = {},
): SpringState {
  const x = options.x ?? 1.2
  const v = options.v ?? 0
  return createSpringState({
    showEnergy: options.showEnergy ?? false,
    params: { ...DEFAULT_PARAMS, ...params },
    x,
    v,
    initialX: x,
    initialV: v,
    time: 0,
    running: false,
    history: [{ t: 0, x }],
  })
}

/** Ek = 1/2 m v^2 */
export function kineticEnergy(state: Pick<SpringState, "v" | "params">): number {
  return 0.5 * state.params.mass * state.v * state.v
}

/** Ep = 1/2 k x^2 */
export function potentialEnergy(state: Pick<SpringState, "x" | "params">): number {
  return 0.5 * state.params.k * state.x * state.x
}

/** E = Ek + Ep (decays with damping, conserved when damping = 0 up to integration error). */
export function mechanicalEnergy(state: Pick<SpringState, "x" | "v" | "params">): number {
  return kineticEnergy(state) + potentialEnergy(state)
}

export function setSpringParam(
  state: SpringState,
  key: keyof SpringParams,
  value: number,
): SpringState {
  const ranges: Record<keyof SpringParams, [number, number]> = {
    mass: [0.2, 5],
    k: [1, 30],
    damping: [0, 4],
  }
  const [min, max] = ranges[key]
  const params = { ...state.params, [key]: clamp(value, min, max) }
  return {
    ...state,
    params,
    a: springAcceleration({ x: state.x, v: state.v }, params),
  }
}

export function setSpringRunning(state: SpringState, running: boolean): SpringState {
  return { ...state, running }
}

export function stepSpring(state: SpringState, dt: number): SpringState {
  const next = stepDampedSpring({ x: state.x, v: state.v }, state.params, dt)
  const time = state.time + dt
  const a = springAcceleration(next, state.params)
  const history = [...state.history, { t: time, x: next.x }]
  while (history.length > HISTORY_CAPACITY) history.shift()
  while (history.length > 1 && time - history[0].t > HISTORY_WINDOW) history.shift()

  return {
    ...state,
    time,
    x: next.x,
    v: next.v,
    a,
    history,
  }
}

export function toSpringObject(state: SpringState): SpringSnapshot {
  return {
    id: "spring-demo",
    name: "弹簧振子",
    kind: "dynamics",
    summary: "有阻尼的一维谐振子，固定步长积分驱动连续状态。",
    structure: {
      equilibrium: 0,
      params: { ...state.params },
    },
    properties: {
      mass: round(state.params.mass, 2),
      k: round(state.params.k, 2),
      damping: round(state.params.damping, 2),
      x: round(state.x, 4),
      v: round(state.v, 4),
      a: round(state.a, 4),
      time: round(state.time, 3),
    },
    state,
  }
}

export function springPropertyRows(state: SpringState): PropertyRow[] {
  return [
    { label: "时间 t", value: fmt(state.time, 2), unit: "s" },
    { label: "位移 x", value: fmt(state.x, 3), unit: "m" },
    { label: "速度 v", value: fmt(state.v, 3), unit: "m/s" },
    { label: "加速度 a", value: fmt(state.a, 3), unit: "m/s²" },
    { label: "质量 m", value: fmt(state.params.mass, 2), unit: "kg" },
    { label: "劲度 k", value: fmt(state.params.k, 2), unit: "N/m" },
    { label: "阻尼 c", value: fmt(state.params.damping, 2), unit: "N·s/m" },
  ]
}
