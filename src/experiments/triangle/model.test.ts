import { describe, expect, it } from "vitest"
import { createTriangleState, moveVertex, resetTriangle, setShowHelpers } from "./model"

describe("triangle model", () => {
  it("computes right-triangle metrics for the default pose", () => {
    const state = createTriangleState({
      A: { x: 0, y: 0 },
      B: { x: 3, y: 0 },
      C: { x: 0, y: 4 },
    })

    expect(state.sides.a).toBeCloseTo(5)
    expect(state.sides.b).toBeCloseTo(4)
    expect(state.sides.c).toBeCloseTo(3)
    expect(state.area).toBeCloseTo(6)
    expect(state.angles.A).toBeCloseTo(Math.PI / 2)
  })

  it("updates sides and area when a vertex moves", () => {
    let state = resetTriangle()
    const before = state.area
    state = moveVertex(state, "C", { x: 300, y: 40 })
    expect(state.vertices.C.y).toBe(40)
    expect(state.area).not.toBeCloseTo(before)
    expect(state.sides.a + state.sides.b).toBeGreaterThan(state.sides.c)
  })

  it("clamps vertices inside bounds", () => {
    const state = moveVertex(resetTriangle(), "A", { x: -100, y: 999 })
    expect(state.vertices.A.x).toBe(24)
    expect(state.vertices.A.y).toBe(376)
  })

  it("toggles helper visibility without changing geometry", () => {
    const base = resetTriangle()
    const next = setShowHelpers(base, false)
    expect(next.showHelpers).toBe(false)
    expect(next.area).toBe(base.area)
    expect(next.sides).toEqual(base.sides)
  })
})
