import { describe, expect, it } from "vitest"
import { BLUEPRINT_SCHEMA_VERSION, validateBlueprint, type ObjectBlueprint } from "./blueprint"

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    objectType: "spring-oscillator",
    name: "Demo",
    parameters: { mass: 2 },
    ...overrides,
  }
}

const codes = (input: unknown) => validateBlueprint(input).issues.map((i) => i.code)

describe("validateBlueprint", () => {
  it("accepts a minimal and a full blueprint", () => {
    expect(validateBlueprint(base()).ok).toBe(true)
    const full: ObjectBlueprint = {
      schemaVersion: 1,
      objectType: "spring-oscillator",
      name: "Damped",
      description: "x",
      parameters: { mass: 2, stiffness: 15 },
      initialConditions: { position: 0.8 },
      capabilities: ["position", "mechanical-energy"],
      presentation: { showChart: true },
    }
    expect(validateBlueprint(full).ok).toBe(true)
  })

  it("rejects non-objects, bad schema version and unknown type", () => {
    expect(codes(null)).toContain("not_object")
    expect(codes([])).toContain("not_object")
    expect(codes(base({ schemaVersion: 2 }))).toContain("unsupported_schema")
    expect(codes(base({ objectType: "pendulum" }))).toContain("unknown_type")
  })

  it("rejects missing/invalid basic fields", () => {
    expect(codes(base({ name: "" }))).toContain("missing_field")
    expect(codes(base({ description: 3 }))).toContain("invalid_type")
    expect(codes(base({ parameters: [] }))).toContain("invalid_type")
    expect(codes(base({ initialConditions: "x" }))).toContain("invalid_type")
    expect(codes(base({ capabilities: "position" }))).toContain("invalid_type")
    expect(codes(base({ capabilities: ["a", "a"] }))).toContain("duplicate_key")
    expect(codes(base({ capabilities: [1] }))).toContain("invalid_type")
  })

  it("rejects unknown fields and Forma-owned fields such as id/state", () => {
    expect(codes(base({ extra: 1 }))).toContain("unknown_field")
    expect(codes(base({ id: "obj-1" }))).toContain("forbidden_field")
    expect(codes(base({ state: {} }))).toContain("forbidden_field")
  })

  it("rejects executable-looking fields, functions and non-finite numbers in data bags", () => {
    expect(codes(base({ script: "alert(1)" }))).toContain("forbidden_field")
    expect(codes(base({ parameters: { handler: "x" } }))).toContain("forbidden_field")
    expect(codes(base({ presentation: { nested: { eval: "1" } } }))).toContain("forbidden_field")
    expect(codes(base({ parameters: { mass: () => 1 } }))).toContain("invalid_type")
    expect(codes(base({ parameters: { mass: Number.NaN } }))).toContain("non_finite")
  })
})
