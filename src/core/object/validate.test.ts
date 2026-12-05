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

  it("rejects missing schemaVersion and unknown kind", () => {
    const base = describeTriangle(resetTriangle())
    expect(validateDescriptor({ ...base, schemaVersion: 99 }).ok).toBe(false)
    expect(validateDescriptor({ ...base, kind: "widget" }).ok).toBe(false)
  })
})
