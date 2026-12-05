import { describe, expect, it } from "vitest"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateDescriptor } from "@/core/object/validate"
import { triangleAdapter } from "./adapter"
import {
  applyTrianglePatch,
  describeTriangle,
  materializeTriangle,
  validateTriangleDomain,
} from "./descriptor"
import { createTriangleState, moveVertex, resetTriangle } from "./model"

describe("triangle descriptor contract", () => {
  it("round-trips through restore adapter", () => {
    let state = resetTriangle()
    state = moveVertex(state, "C", { x: 310, y: 60 })
    state = applyTrianglePatch(state, {
      op: "setProperty",
      key: "showHelpers",
      value: false,
    }).state

    const descriptor = describeTriangle(state)
    expect(validateDescriptor(descriptor).ok).toBe(true)
    expect(validateTriangleDomain(descriptor).ok).toBe(true)

    const restored = restoreWithAdapter(triangleAdapter, descriptor)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.state.vertices.C).toEqual(state.vertices.C)
    expect(restored.state.showHelpers).toBe(false)
    expect(restored.state.area).toBeCloseTo(state.area, 5)
  })

  it("allows collinear zero-area triangles but rejects coincident vertices", () => {
    const collinearState = createTriangleState(
      {
        A: { x: 0, y: 0 },
        B: { x: 10, y: 0 },
        C: { x: 20, y: 0 },
      },
      true,
    )
    expect(collinearState.area).toBeCloseTo(0)
    const descriptor = describeTriangle(collinearState)
    expect(restoreWithAdapter(triangleAdapter, descriptor).ok).toBe(true)

    const coincident = describeTriangle(collinearState)
    coincident.state = {
      showHelpers: true,
      vertices: {
        A: { x: 0, y: 0 },
        B: { x: 0, y: 0 },
        C: { x: 10, y: 0 },
      },
    }
    const bad = validateTriangleDomain(coincident)
    expect(bad.ok).toBe(false)
    expect(bad.issues.some((i) => i.code === "domain_invalid")).toBe(true)
  })

  it("rejects property/state authority conflicts and keeps patch failures intact", () => {
    const state = resetTriangle()
    const descriptor = describeTriangle(state)
    const conflict = {
      ...descriptor,
      properties: { ...descriptor.properties, showHelpers: !state.showHelpers },
    }
    expect(restoreWithAdapter(triangleAdapter, conflict).ok).toBe(false)

    const before = structuredClone(state)
    const rejected = applyTrianglePatch(state, {
      op: "setProperty",
      key: "area",
      value: 12,
    })
    expect(rejected.ok).toBe(false)
    expect(rejected.state).toEqual(before)
    expect(materializeTriangle(descriptor).showHelpers).toBe(true)
  })
})
