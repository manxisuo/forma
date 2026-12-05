export interface DampedSpringState {
  x: number
  v: number
}

/**
 * Semi-implicit Euler for ẋ = v, v̇ = (-k x - c v) / m.
 * Stable enough for the demo spring and easy to unit-test.
 */
export function stepDampedSpring(
  state: DampedSpringState,
  params: { mass: number; k: number; damping: number },
  dt: number,
): DampedSpringState {
  const m = Math.max(params.mass, 1e-6)
  const a = (-params.k * state.x - params.damping * state.v) / m
  const v = state.v + a * dt
  const x = state.x + v * dt
  return { x, v }
}

export function springAcceleration(
  state: DampedSpringState,
  params: { mass: number; k: number; damping: number },
): number {
  const m = Math.max(params.mass, 1e-6)
  return (-params.k * state.x - params.damping * state.v) / m
}
