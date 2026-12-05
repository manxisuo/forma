import { describe, expect, it } from "vitest"
import {
  createSpringState,
  kineticEnergy,
  mechanicalEnergy,
  potentialEnergy,
  resetSpring,
  setSpringParam,
  stepSpring,
} from "./model"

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

  it("computes kinetic, potential and mechanical energy", () => {
    const state = createSpringState({ x: 2, v: 3, params: { mass: 2, k: 10, damping: 0 } })
    expect(kineticEnergy(state)).toBeCloseTo(9)
    expect(potentialEnergy(state)).toBeCloseTo(20)
    expect(mechanicalEnergy(state)).toBeCloseTo(29)
  })

  it("roughly conserves mechanical energy when undamped", () => {
    let state = createSpringState({ x: 1, v: 0, params: { mass: 1, k: 10, damping: 0 } })
    const e0 = mechanicalEnergy(state)
    for (let i = 0; i < 1200; i += 1) {
      state = stepSpring(state, 1 / 240)
      expect(Math.abs(mechanicalEnergy(state) - e0) / e0).toBeLessThan(0.05)
    }
  })

  it("loses mechanical energy when damped", () => {
    let state = createSpringState({ x: 1, v: 0, params: { mass: 1, k: 10, damping: 0.8 } })
    const e0 = mechanicalEnergy(state)
    for (let i = 0; i < 1200; i += 1) state = stepSpring(state, 1 / 240)
    expect(mechanicalEnergy(state)).toBeLessThan(e0 * 0.5)
  })

  it("defaults showEnergy to false and keeps it across steps and reset", () => {
    expect(resetSpring().showEnergy).toBe(false)
    const on = createSpringState({ showEnergy: true })
    expect(stepSpring(on, 1 / 60).showEnergy).toBe(true)
    expect(resetSpring(undefined, { showEnergy: true }).showEnergy).toBe(true)
  })

  it("clamps parameters into safe ranges", () => {
    const state = setSpringParam(resetSpring(), "mass", 99)
    expect(state.params.mass).toBe(5)
  })
})
