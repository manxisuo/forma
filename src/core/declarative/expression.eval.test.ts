import { describe, expect, it } from "vitest"
import type { ValidationIssue } from "@/core/object/validate"
import { evalExpr, validateExpr } from "./expression"
import { LIMITS } from "./limits"
import type { Expr, Value } from "./types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const run = (expr: unknown, env: Record<string, Value> = {}) => evalExpr(expr as Expr, env)
const value = (expr: unknown, env: Record<string, Value> = {}) => {
  const result = run(expr, env)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

function issuesOf(expr: unknown, names: string[] = ["x"]): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  validateExpr(expr, "expr", new Set(names), issues)
  return issues
}

function nest(depth: number): Expr {
  let node: Expr = c(1)
  for (let i = 1; i < depth; i += 1) node = { op: "neg", arg: node }
  return node
}

describe("expression evaluation", () => {
  it("does arithmetic", () => {
    expect(value({ op: "add", args: [c(1), c(2), c(3)] })).toBe(6)
    expect(value({ op: "sub", args: [c(10), c(4)] })).toBe(6)
    expect(value({ op: "mul", args: [c(2), c(3), c(4)] })).toBe(24)
    expect(value({ op: "div", args: [c(9), c(2)] })).toBe(4.5)
    expect(value({ op: "mod", args: [c(9), c(4)] })).toBe(1)
    expect(value({ op: "neg", arg: c(5) })).toBe(-5)
  })

  it("compares numbers and strings", () => {
    expect(value({ op: "gt", left: c(2), right: c(1) })).toBe(true)
    expect(value({ op: "gte", left: c(1), right: c(1) })).toBe(true)
    expect(value({ op: "lt", left: c(2), right: c(1) })).toBe(false)
    expect(value({ op: "lte", left: c(1), right: c(1) })).toBe(true)
    expect(value({ op: "eq", left: c("a"), right: c("a") })).toBe(true)
    expect(value({ op: "neq", left: c("a"), right: c("b") })).toBe(true)
    expect(value({ op: "lt", left: c("a"), right: c("b") })).toBe(true)
  })

  it("rejects mixed-type comparison and arithmetic", () => {
    expect(run({ op: "eq", left: c(1), right: c("1") }).ok).toBe(false)
    expect(run({ op: "add", args: [c(1), c("2")] }).ok).toBe(false)
    expect(run({ op: "gt", left: c(true), right: c(false) }).ok).toBe(false)
  })

  it("does boolean logic with short-circuit", () => {
    expect(value({ op: "and", args: [c(true), c(false)] })).toBe(false)
    expect(value({ op: "or", args: [c(false), c(true)] })).toBe(true)
    expect(value({ op: "not", arg: c(false) })).toBe(true)
    // the right side would be an error if it were evaluated
    expect(value({ op: "and", args: [c(false), v("missing")] })).toBe(false)
    expect(value({ op: "or", args: [c(true), v("missing")] })).toBe(true)
    expect(run({ op: "and", args: [c(1), c(true)] }).ok).toBe(false)
  })

  it("evaluates only the taken branch of if", () => {
    const div0: Expr = { op: "div", args: [c(1), c(0)] }
    expect(value({ op: "if", cond: c(true), then: c("yes"), else: div0 })).toBe("yes")
    expect(value({ op: "if", cond: c(false), then: div0, else: c("no") })).toBe("no")
    expect(run({ op: "if", cond: c(1), then: c(1), else: c(2) }).ok).toBe(false)
  })

  it("supports the math function set", () => {
    const call = (name: string, ...args: number[]) => value({ op: "call", name, args: args.map(c) })
    expect(call("abs", -3)).toBe(3)
    expect(call("min", 3, 1, 2)).toBe(1)
    expect(call("max", 3, 1, 2)).toBe(3)
    expect(call("round", 2.5)).toBe(3)
    expect(call("floor", 2.9)).toBe(2)
    expect(call("ceil", 2.1)).toBe(3)
    expect(call("sqrt", 9)).toBe(3)
    expect(call("pow", 2, 10)).toBe(1024)
    expect(call("sin", 0)).toBe(0)
    expect(call("cos", 0)).toBe(1)
    expect(call("tan", 0)).toBe(0)
  })

  it("reports division and modulo by zero as errors", () => {
    expect(run({ op: "div", args: [c(1), c(0)] })).toEqual({ ok: false, error: "division by zero" })
    expect(run({ op: "mod", args: [c(1), c(0)] }).ok).toBe(false)
  })

  it("never yields NaN or Infinity", () => {
    expect(run({ op: "call", name: "sqrt", args: [c(-1)] }).ok).toBe(false)
    expect(run({ op: "call", name: "pow", args: [c(10), c(1000)] }).ok).toBe(false)
    expect(run({ op: "mul", args: [c(1e308), c(10)] }).ok).toBe(false)
    expect(run({ op: "const", value: Number.NaN }).ok).toBe(false)
  })

  it("reads variables and rejects unknown ones", () => {
    expect(value(v("x"), { x: 4 })).toBe(4)
    expect(run(v("nope"), { x: 4 }).ok).toBe(false)
    // prototype keys are not variables
    expect(run(v("toString"), {}).ok).toBe(false)
    expect(run(v("__proto__"), {}).ok).toBe(false)
  })

  it("returns errors instead of throwing for malformed input", () => {
    expect(run({ op: "frobnicate" }).ok).toBe(false)
    expect(run(null).ok).toBe(false)
    expect(run({ op: "add", args: "nope" }).ok).toBe(false)
    expect(run({ op: "call", name: "eval", args: [c(1)] }).ok).toBe(false)
  })

  it("enforces depth and node limits at eval time too", () => {
    expect(run(nest(LIMITS.maxAstDepth)).ok).toBe(true)
    expect(run(nest(LIMITS.maxAstDepth + 1)).ok).toBe(false)
    const wide: Expr = {
      op: "add",
      args: Array.from(
        { length: 8 },
        () => ({ op: "add", args: Array.from({ length: 8 }, () => c(1)) }) as Expr,
      ),
    }
    expect(run(wide).ok).toBe(true)
    const huge: Expr = {
      op: "add",
      args: Array.from({ length: 8 }, () => wide),
    }
    expect(run(huge).ok).toBe(false)
  })
})

describe("expression validation", () => {
  it("accepts a well-formed expression", () => {
    expect(issuesOf({ op: "add", args: [v("x"), c(1)] })).toEqual([])
  })

  it("flags unknown variables, ops and functions", () => {
    expect(issuesOf(v("y"))[0].code).toBe("unknown_reference")
    expect(issuesOf({ op: "exec", args: [] })[0].code).toBe("invalid_type")
    expect(issuesOf({ op: "call", name: "eval", args: [c(1)] })[0].code).toBe("invalid_type")
  })

  it("checks arity", () => {
    expect(issuesOf({ op: "sub", args: [c(1)] })).not.toEqual([])
    expect(issuesOf({ op: "call", name: "pow", args: [c(1)] })).not.toEqual([])
    expect(issuesOf({ op: "and", args: [c(true)] })).not.toEqual([])
  })

  it("enforces depth limit", () => {
    expect(issuesOf(nest(LIMITS.maxAstDepth))).toEqual([])
    const issues = issuesOf(nest(LIMITS.maxAstDepth + 1))
    expect(issues).toHaveLength(1)
    expect(issues[0].code).toBe("limit_exceeded")
  })

  it("enforces node limit and stops early", () => {
    const row = (n: number): Expr => ({ op: "add", args: Array.from({ length: n }, () => c(1)) })
    const big: Expr = { op: "add", args: Array.from({ length: 8 }, () => row(8)) } // 1 + 8 + 64 = 73
    expect(issuesOf(big)).toEqual([])
    const tooBig: Expr = {
      op: "add",
      args: Array.from({ length: 8 }, () => ({ op: "add", args: [big, big] }) as Expr),
    }
    const issues = issuesOf(tooBig)
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toContain(String(LIMITS.maxAstNodes))
  })

  it("rejects non-finite and over-long constants", () => {
    expect(issuesOf(c(Number.POSITIVE_INFINITY))[0].code).toBe("non_finite")
    expect(issuesOf(c("x".repeat(LIMITS.maxStringLength + 1)))[0].code).toBe("limit_exceeded")
  })
})
