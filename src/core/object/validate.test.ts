import { describe, expect, it } from "vitest"
import { describeSpring } from "@/experiments/spring/descriptor"
import { resetSpring } from "@/experiments/spring/model"
import { describeTcp } from "@/experiments/tcp/descriptor"
import { resetTcp } from "@/experiments/tcp/model"
import { describeTriangle } from "@/experiments/triangle/descriptor"
import { resetTriangle } from "@/experiments/triangle/model"
import { validateDescriptor } from "./validate"

describe("validateDescriptor", () => {
  it("accepts descriptors from all three experiments", () => {
    for (const descriptor of [
      describeTriangle(resetTriangle()),
      describeSpring(resetSpring()),
      describeTcp(resetTcp()),
    ]) {
      const result = validateDescriptor(descriptor)
      expect(result.ok, JSON.stringify(result.issues)).toBe(true)
    }
  })

  it("requires a known objectType on every descriptor", () => {
    const types = [
      describeTriangle(resetTriangle()).objectType,
      describeSpring(resetSpring()).objectType,
      describeTcp(resetTcp()).objectType,
    ]
    expect(types).toEqual(["triangle", "spring-oscillator", "tcp-state-machine"])

    const base = describeTriangle(resetTriangle())
    const { objectType: _omit, ...missing } = base
    expect(validateDescriptor(missing).issues.some((i) => i.code === "unknown_type")).toBe(true)
    expect(
      validateDescriptor({ ...base, objectType: "pendulum" }).issues.some(
        (i) => i.code === "unknown_type",
      ),
    ).toBe(true)
  })

  it("rejects unsupported schema and unknown kind with codes", () => {
    const base = describeTriangle(resetTriangle())
    const schema = validateDescriptor({ ...base, schemaVersion: 99 })
    expect(schema.ok).toBe(false)
    expect(schema.issues.some((i) => i.code === "unsupported_schema")).toBe(true)

    const kind = validateDescriptor({ ...base, kind: "widget" })
    expect(kind.ok).toBe(false)
    expect(kind.issues.some((i) => i.code === "unknown_kind")).toBe(true)
  })

  it("rejects type mismatches, out-of-range values, and duplicates", () => {
    const base = describeSpring(resetSpring())
    const typed = validateDescriptor({
      ...base,
      properties: { ...base.properties, k: "stiff" },
    })
    expect(typed.issues.some((i) => i.code === "type_mismatch")).toBe(true)

    const ranged = validateDescriptor({
      ...base,
      properties: { ...base.properties, k: 99 },
    })
    expect(ranged.issues.some((i) => i.code === "out_of_range")).toBe(true)

    const dup = validateDescriptor({
      ...base,
      propertyDefs: [...base.propertyDefs, base.propertyDefs[0]],
    })
    expect(dup.issues.some((i) => i.code === "duplicate_key")).toBe(true)
  })

  it("rejects unknown top-level fields and non-finite numbers", () => {
    const base = describeSpring(resetSpring())
    const unknown = validateDescriptor({ ...base, extra: true })
    expect(unknown.issues.some((i) => i.code === "unknown_field")).toBe(true)

    const nan = validateDescriptor({
      ...base,
      properties: { ...base.properties, x: Number.NaN },
    })
    expect(nan.issues.some((i) => i.code === "non_finite")).toBe(true)
  })
})
