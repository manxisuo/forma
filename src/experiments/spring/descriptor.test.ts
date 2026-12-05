import { describe, expect, it } from "vitest"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateDescriptor } from "@/core/object/validate"
import { springAdapter } from "./adapter"
import { applySpringPatch, describeSpring, validateSpringDomain } from "./descriptor"
import { resetSpring, stepSpring } from "./model"

describe("spring descriptor contract", () => {
  it("round-trips continuous state and parameters from state authority", () => {
    let state = resetSpring()
    state = applySpringPatch(state, { op: "setProperty", key: "k", value: 18 }).state
    state = stepSpring(state, 1 / 60)
    state = stepSpring(state, 1 / 60)

    const descriptor = describeSpring(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)
    expect(validateSpringDomain(descriptor).ok).toBe(true)

    const restored = restoreWithAdapter(springAdapter, descriptor)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.state.params.k).toBeCloseTo(18)
    expect(restored.state.x).toBeCloseTo(state.x, 5)
    expect(restored.state.v).toBeCloseTo(state.v, 5)
    expect(restored.state.time).toBeCloseTo(state.time, 5)
  })

  it("rejects divergent properties.k vs state.params.k instead of silent pick", () => {
    const descriptor = describeSpring(resetSpring())
    const conflict = {
      ...descriptor,
      properties: { ...descriptor.properties, k: 22 },
      state: {
        ...descriptor.state,
        params: { ...(descriptor.state.params as object), k: 8 },
      },
    }
    const result = restoreWithAdapter(springAdapter, conflict)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues.some((i) => i.code === "authority_conflict")).toBe(true)
  })

  it("rejects illegal patches without mutating state", () => {
    const state = resetSpring()
    const before = structuredClone(state)

    expect(applySpringPatch(state, { op: "setProperty", key: "k", value: 99 }).ok).toBe(false)
    expect(applySpringPatch(state, { op: "setProperty", key: "x", value: 1 }).ok).toBe(false)
    expect(applySpringPatch(state, { op: "invoke", behaviorId: "nope" }).ok).toBe(false)
    expect(state).toEqual(before)

    const nanDescriptor = describeSpring(state)
    nanDescriptor.state = { ...nanDescriptor.state, x: Number.NaN }
    expect(validateSpringDomain(nanDescriptor).ok).toBe(false)
  })

  it("lets legal patches change dynamics that the model then obeys", () => {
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
  })
})
