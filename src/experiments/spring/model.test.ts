import { describe, expect, it } from "vitest"
import { createSpringState, resetSpring, setSpringParam, stepSpring } from "./model"

describe("spring model", () => {
  it("starts with positive displacement and zero velocity", () => {
    const state = resetSpring()
    expect(state.x).toBeCloseTo(1.2)
    expect(state.v).toBe(0)
    expect(state.a).toBeLessThan(0)
  })

  it("moves toward equilibrium under restoring force", () => {
    let state = createSpringState({ x: 1, v: 0, params: { mass: 1, k: 10, damping: 0 } })
    for (let i = 0; i < 40; i += 1) {
      state = stepSpring(state, 1 / 120)
    }
    expect(state.x).toBeLessThan(1)
    expect(state.v).toBeLessThan(0)
  })

  it("damps amplitude over time", () => {
    let state = createSpringState({
      x: 1,
      v: 0,
      params: { mass: 1, k: 12, damping: 1.2 },
    })
    let peak = Math.abs(state.x)
    for (let i = 0; i < 1200; i += 1) {
      state = stepSpring(state, 1 / 120)
      peak = Math.max(peak, Math.abs(state.x))
    }
    expect(Math.abs(state.x)).toBeLessThan(0.2)
    expect(peak).toBeGreaterThan(0.5)
  })

  it("clamps parameters into safe ranges", () => {
    const state = setSpringParam(resetSpring(), "mass", 99)
    expect(state.params.mass).toBe(5)
  })
})
