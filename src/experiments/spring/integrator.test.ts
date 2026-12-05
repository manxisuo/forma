import { describe, expect, it } from "vitest"
import { springAcceleration, stepDampedSpring } from "@/core/simulation/integrator"

describe("damped spring integrator", () => {
  it("computes restoring acceleration", () => {
    expect(springAcceleration({ x: 2, v: 0 }, { mass: 1, k: 5, damping: 0 })).toBeCloseTo(-10)
  })

  it("advances state with semi-implicit Euler", () => {
    const next = stepDampedSpring({ x: 1, v: 0 }, { mass: 1, k: 4, damping: 0 }, 0.01)
    expect(next.v).toBeCloseTo(-0.04)
    expect(next.x).toBeCloseTo(0.9996)
  })
})
