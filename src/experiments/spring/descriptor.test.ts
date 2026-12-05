import { describe, expect, it } from "vitest"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateDescriptor } from "@/core/object/validate"
import { springAdapter } from "./adapter"
import { applySpringPatch, describeSpring, validateSpringDomain } from "./descriptor"
import { createSpringState, resetSpring, stepSpring } from "./model"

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

  it("sets objectType and supports custom identity with demo defaults", () => {
    const demo = describeSpring(resetSpring())
    expect(demo.objectType).toBe("spring-oscillator")
    expect(demo.id).toBe("spring-demo")
    expect(demo.name).toBe("弹簧振子")

    const custom = describeSpring(resetSpring(), { id: "obj-abc123", name: "A" })
    expect(custom.id).toBe("obj-abc123")
    expect(custom.name).toBe("A")
    expect(custom.summary).toBe(demo.summary)
  })

  it("exposes derived read-only energy properties only when showEnergy is true", () => {
    const off = describeSpring(resetSpring())
    expect(off.propertyDefs.some((d) => d.key === "mechanicalEnergy")).toBe(false)
    expect(off.state.showEnergy).toBe(false)

    const state = resetSpring(undefined, { showEnergy: true })
    const on = describeSpring(state)
    for (const key of ["kineticEnergy", "potentialEnergy", "mechanicalEnergy"]) {
      const def = on.propertyDefs.find((d) => d.key === key)
      expect(def, key).toBeDefined()
      expect(def?.writable).toBeFalsy()
      expect(typeof on.properties[key]).toBe("number")
    }
    expect(on.properties.mechanicalEnergy).toBeCloseTo(0.5 * 8 * 1.2 * 1.2, 2)
    expect(validateDescriptor(on).ok).toBe(true)
    expect(restoreWithAdapter(springAdapter, on).ok).toBe(true)
    expect(
      applySpringPatch(state, { op: "setProperty", key: "mechanicalEnergy", value: 1 }).ok,
    ).toBe(false)
  })

  it("rejects energy projections that disagree with state.showEnergy or state", () => {
    const on = describeSpring(resetSpring(undefined, { showEnergy: true }))
    const wrongValue = {
      ...on,
      properties: { ...on.properties, mechanicalEnergy: 99 },
    }
    const r1 = restoreWithAdapter(springAdapter, wrongValue)
    expect(r1.ok).toBe(false)

    const missing = { ...on, properties: { ...on.properties } } as typeof on
    delete (missing.properties as Record<string, unknown>).kineticEnergy
    expect(validateDescriptor(missing).ok).toBe(false)

    const off = describeSpring(resetSpring())
    const extra = {
      ...off,
      propertyDefs: on.propertyDefs,
      properties: on.properties,
    }
    expect(restoreWithAdapter(springAdapter, extra).ok).toBe(false)

    const badType = { ...on, state: { ...on.state, showEnergy: "yes" } }
    expect(restoreWithAdapter(springAdapter, badType).ok).toBe(false)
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

describe("spring reset", () => {
  it("restores the initial position and velocity it was created with", () => {
    let state = createSpringState({ x: 0.5, v: 0.8 })
    expect(state.initialX).toBe(0.5)
    expect(state.initialV).toBe(0.8)
    for (let i = 0; i < 60; i += 1) state = stepSpring(state, 1 / 60)
    expect(state.x).not.toBeCloseTo(0.5)

    const reset = applySpringPatch(state, { op: "invoke", behaviorId: "reset" }).state
    expect(reset.x).toBe(0.5)
    expect(reset.v).toBe(0.8)
    expect(reset.time).toBe(0)
    expect(reset.initialX).toBe(0.5)
  })

  it("keeps the initials across describe / restore and falls back to the defaults for old state", () => {
    const stepped = stepSpring(createSpringState({ x: -0.7, v: 0 }), 1 / 60)
    const restored = restoreWithAdapter(
      springAdapter,
      JSON.parse(JSON.stringify(describeSpring(stepped))),
    )
    expect(restored.ok).toBe(true)
    if (restored.ok) {
      expect(restored.state.initialX).toBe(-0.7)
      const reset = applySpringPatch(restored.state, { op: "invoke", behaviorId: "reset" }).state
      expect(reset.x).toBe(-0.7)
    }

    const legacy = JSON.parse(JSON.stringify(describeSpring(createSpringState({ x: 0.3 }))))
    delete legacy.state.initialX
    delete legacy.state.initialV
    const old = restoreWithAdapter(springAdapter, legacy)
    expect(old.ok).toBe(true)
    if (old.ok) expect(old.state.initialX).toBe(0.3)
  })
})
