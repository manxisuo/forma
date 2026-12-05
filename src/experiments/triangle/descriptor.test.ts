import { describe, expect, it } from "vitest"
import { validateDescriptor } from "@/core/object/validate"
import { applyTrianglePatch, describeTriangle, hydrateTriangle } from "./descriptor"
import { moveVertex, resetTriangle } from "./model"

describe("triangle descriptor contract", () => {
  it("round-trips through describe → validate → hydrate", () => {
    let state = resetTriangle()
    state = moveVertex(state, "C", { x: 310, y: 60 })
    state = applyTrianglePatch(state, {
      op: "setProperty",
      key: "showHelpers",
      value: false,
    }).state

    const descriptor = describeTriangle(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)

    const restored = hydrateTriangle(descriptor)
    expect(restored.vertices.C).toEqual(state.vertices.C)
    expect(restored.showHelpers).toBe(false)
    expect(restored.area).toBeCloseTo(state.area, 5)
  })

  it("applies behavior patches without breaking geometry rules", () => {
    let state = resetTriangle()
    const before = state.area
    state = applyTrianglePatch(state, { op: "invoke", behaviorId: "toggleHelpers" }).state
    expect(state.showHelpers).toBe(false)
    expect(state.area).toBe(before)

    state = applyTrianglePatch(state, { op: "invoke", behaviorId: "reset" }).state
    expect(state.showHelpers).toBe(true)
    expect(describeTriangle(state).properties.showHelpers).toBe(true)
  })
})
