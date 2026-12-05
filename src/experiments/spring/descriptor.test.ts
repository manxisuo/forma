import { describe, expect, it } from "vitest"
import { validateDescriptor } from "@/core/object/validate"
import { applySpringPatch, describeSpring, hydrateSpring } from "./descriptor"
import { resetSpring, stepSpring } from "./model"

describe("spring descriptor contract", () => {
  it("round-trips continuous state and parameters", () => {
    let state = resetSpring()
    state = applySpringPatch(state, { op: "setProperty", key: "k", value: 18 }).state
    state = stepSpring(state, 1 / 60)
    state = stepSpring(state, 1 / 60)

    const descriptor = describeSpring(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)

    const restored = hydrateSpring(descriptor)
    expect(restored.params.k).toBeCloseTo(18)
    expect(restored.x).toBeCloseTo(state.x, 5)
    expect(restored.v).toBeCloseTo(state.v, 5)
    expect(restored.time).toBeCloseTo(state.time, 5)
  })

  it("lets patches change dynamics that the model then obeys", () => {
    let soft = applySpringPatch(resetSpring(), {
      op: "setProperty",
      key: "k",
      value: 2,
    }).state
    let stiff = applySpringPatch(resetSpring(), {
      op: "setProperty",
      key: "k",
      value: 25,
    }).state

    for (let i = 0; i < 30; i += 1) {
      soft = stepSpring(soft, 1 / 120)
      stiff = stepSpring(stiff, 1 / 120)
    }

    expect(Math.abs(stiff.v)).toBeGreaterThan(Math.abs(soft.v))

    soft = applySpringPatch(soft, { op: "invoke", behaviorId: "reset" }).state
    expect(soft.x).toBeCloseTo(1.2)
    expect(soft.time).toBe(0)
  })
})
