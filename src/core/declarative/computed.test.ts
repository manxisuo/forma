import { describe, expect, it } from "vitest"
import { evaluateComputed, orderComputed } from "./computed"
import { c, makeDefinition, v } from "./test-helpers"
import type { ComputedDef } from "./types"
import { validateDefinition } from "./validate"

const num = (key: string, expr: ComputedDef["expr"]): ComputedDef => ({ key, type: "number", expr })

describe("computed ordering", () => {
  it("orders dependencies before dependents regardless of declaration order", () => {
    const defs = [
      num("c", { op: "add", args: [v("b"), c(1)] }),
      num("b", { op: "mul", args: [v("a"), c(2)] }),
      num("a", c(5)),
    ]
    const ordered = orderComputed(defs)
    expect(ordered.ok).toBe(true)
    if (ordered.ok) expect(ordered.order.map((d) => d.key)).toEqual(["a", "b", "c"])
  })

  it("keeps declaration order for independent values", () => {
    const ordered = orderComputed([num("x", c(1)), num("y", c(2)), num("z", c(3))])
    expect(ordered.ok && ordered.order.map((d) => d.key)).toEqual(["x", "y", "z"])
  })

  it("detects cycles and self references", () => {
    const cyc = orderComputed([num("a", v("b")), num("b", v("a")), num("ok", c(1))])
    expect(cyc).toEqual({ ok: false, cycle: ["a", "b"] })
    expect(orderComputed([num("self", v("self"))]).ok).toBe(false)
  })

  it("is surfaced by the definition validator as cycle_detected", () => {
    const result = validateDefinition(
      makeDefinition({ computed: [num("a", v("b")), num("b", v("a"))] }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(result.issues.some((issue) => issue.code === "cycle_detected")).toBe(true)
  })
})

describe("computed evaluation", () => {
  it("evaluates in order on top of the base env", () => {
    const ordered = orderComputed([
      num("double", { op: "mul", args: [v("n"), c(2)] }),
      num("plusOne", { op: "add", args: [v("double"), c(1)] }),
    ])
    expect(ordered.ok).toBe(true)
    if (!ordered.ok) return
    const result = evaluateComputed(ordered.order, { n: 4 })
    expect(result.ok && result.values).toEqual({ double: 8, plusOne: 9 })
    expect(result.ok && result.env.n).toBe(4)
  })

  it("fails the whole pass on an expression error or declared-type mismatch", () => {
    const div0 = evaluateComputed([num("bad", { op: "div", args: [c(1), c(0)] })], {})
    expect(div0.ok).toBe(false)
    const wrongType = evaluateComputed([{ key: "s", type: "string", expr: c(1) }], {})
    expect(wrongType.ok).toBe(false)
  })

  it("does not leak computed values between calls", () => {
    const ordered = orderComputed([num("k", v("n"))])
    if (!ordered.ok) throw new Error("unexpected cycle")
    expect(evaluateComputed(ordered.order, { n: 1 }).ok).toBe(true)
    const second = evaluateComputed(ordered.order, { n: 2 })
    expect(second.ok && second.values.k).toBe(2)
  })
})
