import type { ValidationIssue } from "@/core/object/validate"
import { LIMITS } from "./limits"
import {
  ARITH_OPS,
  COMPARE_OPS,
  LOGIC_OPS,
  MATH_FUNCTIONS,
  UNARY_OPS,
  type Expr,
  type MathFunction,
  type Value,
} from "./types"

/** Evaluation environment: flat name -> value map. */
export type Env = Readonly<Record<string, Value>>

export type EvalResult = { ok: true; value: Value } | { ok: false; error: string }

/** Arity rules for `call`: [min, max] argument counts. */
export const FUNCTION_ARITY: Record<MathFunction, [number, number]> = {
  abs: [1, 1],
  min: [2, 8],
  max: [2, 8],
  round: [1, 1],
  floor: [1, 1],
  ceil: [1, 1],
  sqrt: [1, 1],
  pow: [2, 2],
  sin: [1, 1],
  cos: [1, 1],
  tan: [1, 1],
}

const ARITH_ARITY: Record<(typeof ARITH_OPS)[number], [number, number]> = {
  add: [2, 8],
  mul: [2, 8],
  sub: [2, 2],
  div: [2, 2],
  mod: [2, 2],
}

const ARGS_MAX = 8

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Structural validation of an untrusted expression: known ops, arity, node count,
 * depth, string length, and that every `var` resolves inside `scope`.
 */
export function validateExpr(
  input: unknown,
  path: string,
  scope: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  const counter = { nodes: 0, reported: false }
  walk(input, path, 1, scope, issues, counter)
}

function limit(
  issues: ValidationIssue[],
  counter: { reported: boolean },
  path: string,
  message: string,
): void {
  if (counter.reported) return
  counter.reported = true
  issues.push({ code: "limit_exceeded", path, message })
}

function walk(
  node: unknown,
  path: string,
  depth: number,
  scope: ReadonlySet<string>,
  issues: ValidationIssue[],
  counter: { nodes: number; reported: boolean },
): void {
  if (depth > LIMITS.maxAstDepth) {
    limit(issues, counter, path, `expression deeper than ${LIMITS.maxAstDepth}`)
    return
  }
  counter.nodes += 1
  if (counter.nodes > LIMITS.maxAstNodes) {
    limit(issues, counter, path, `expression has more than ${LIMITS.maxAstNodes} nodes`)
    return
  }
  if (counter.reported) return

  if (!isRecord(node) || typeof node.op !== "string") {
    issues.push({
      code: "invalid_type",
      path,
      message: "expression must be an object with a string `op`",
    })
    return
  }

  const op = node.op
  const child = (value: unknown, sub: string) =>
    walk(value, `${path}.${sub}`, depth + 1, scope, issues, counter)
  const children = (key: string, min: number, max: number) => {
    const args = node[key]
    if (!Array.isArray(args)) {
      issues.push({ code: "invalid_type", path: `${path}.${key}`, message: "must be an array" })
      return
    }
    if (args.length < min || args.length > max) {
      issues.push({
        code: "invalid_type",
        path: `${path}.${key}`,
        message: `${op} takes ${min === max ? min : `${min}..${max}`} argument(s), got ${args.length}`,
      })
      return
    }
    args.forEach((arg, index) => child(arg, `${key}[${index}]`))
  }

  if (op === "const") {
    const value = node.value
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        issues.push({ code: "non_finite", path: `${path}.value`, message: "must be finite" })
      }
    } else if (typeof value === "string") {
      if (value.length > LIMITS.maxStringLength) {
        issues.push({
          code: "limit_exceeded",
          path: `${path}.value`,
          message: `string longer than ${LIMITS.maxStringLength}`,
        })
      }
    } else if (typeof value !== "boolean") {
      issues.push({
        code: "invalid_type",
        path: `${path}.value`,
        message: "const must be number, string or boolean",
      })
    }
    return
  }

  if (op === "var") {
    if (typeof node.name !== "string" || !node.name) {
      issues.push({ code: "missing_field", path: `${path}.name`, message: "required string" })
    } else if (!scope.has(node.name)) {
      issues.push({
        code: "unknown_reference",
        path: `${path}.name`,
        message: `unknown variable "${node.name}"`,
        hint: "use a parameter, variable, computed key, currentState, running or elapsedInState",
      })
    }
    return
  }

  if ((ARITH_OPS as readonly string[]).includes(op)) {
    const [min, max] = ARITH_ARITY[op as (typeof ARITH_OPS)[number]]
    children("args", min, max)
    return
  }
  if ((LOGIC_OPS as readonly string[]).includes(op)) {
    children("args", 2, ARGS_MAX)
    return
  }
  if ((UNARY_OPS as readonly string[]).includes(op)) {
    child(node.arg, "arg")
    return
  }
  if ((COMPARE_OPS as readonly string[]).includes(op)) {
    child(node.left, "left")
    child(node.right, "right")
    return
  }
  if (op === "if") {
    child(node.cond, "cond")
    child(node.then, "then")
    child(node.else, "else")
    return
  }
  if (op === "call") {
    if (
      typeof node.name !== "string" ||
      !(MATH_FUNCTIONS as readonly string[]).includes(node.name)
    ) {
      issues.push({
        code: "invalid_type",
        path: `${path}.name`,
        message: `unknown function ${JSON.stringify(node.name)}`,
        hint: `allowed: ${MATH_FUNCTIONS.join(", ")}`,
      })
      return
    }
    const [min, max] = FUNCTION_ARITY[node.name as MathFunction]
    children("args", min, max)
    return
  }

  issues.push({ code: "invalid_type", path: `${path}.op`, message: `unknown op "${op}"` })
}

/** Names referenced by `var` nodes (defensive: tolerates malformed input, bounded work). */
export function collectVars(expr: unknown): string[] {
  const found = new Set<string>()
  const stack: unknown[] = [expr]
  let visited = 0
  while (stack.length && visited < 10_000) {
    const node = stack.pop()
    visited += 1
    if (!isRecord(node)) continue
    if (node.op === "var" && typeof node.name === "string") found.add(node.name)
    for (const key of ["args", "arg", "left", "right", "cond", "then", "else"]) {
      const value = node[key]
      if (Array.isArray(value)) stack.push(...value)
      else if (value !== undefined) stack.push(value)
    }
  }
  return [...found]
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

class EvalError extends Error {}

function fail(message: string): never {
  throw new EvalError(message)
}

/** Evaluate an expression. Never throws for bad input: returns an error result. */
export function evalExpr(expr: Expr, env: Env): EvalResult {
  const budget = { nodes: 0 }
  try {
    return { ok: true, value: ev(expr, env, 1, budget) }
  } catch (error) {
    if (error instanceof EvalError) return { ok: false, error: error.message }
    throw error
  }
}

function num(value: Value, what: string): number {
  if (typeof value !== "number") fail(`${what} expects number, got ${typeof value}`)
  return value
}

function bool(value: Value, what: string): boolean {
  if (typeof value !== "boolean") fail(`${what} expects boolean, got ${typeof value}`)
  return value
}

function finite(value: number, what: string): number {
  if (!Number.isFinite(value)) fail(`${what} produced a non-finite number`)
  return value
}

function ev(node: Expr, env: Env, depth: number, budget: { nodes: number }): Value {
  if (depth > LIMITS.maxAstDepth) fail(`expression deeper than ${LIMITS.maxAstDepth}`)
  budget.nodes += 1
  if (budget.nodes > LIMITS.maxAstNodes)
    fail(`expression has more than ${LIMITS.maxAstNodes} nodes`)
  if (typeof node !== "object" || node === null) fail("invalid expression node")

  const sub = (child: Expr) => ev(child, env, depth + 1, budget)

  switch (node.op) {
    case "const": {
      const value = node.value
      if (typeof value === "number") return finite(value, "const")
      if (typeof value === "string" || typeof value === "boolean") return value
      return fail("invalid const")
    }
    case "var": {
      if (typeof node.name !== "string" || !Object.prototype.hasOwnProperty.call(env, node.name)) {
        return fail(`unknown variable "${String(node.name)}"`)
      }
      return env[node.name]
    }
    case "add":
    case "mul": {
      const args = argList(node.args, node.op)
      let acc = num(sub(args[0]), node.op)
      for (let i = 1; i < args.length; i += 1) {
        const value = num(sub(args[i]), node.op)
        acc = node.op === "add" ? acc + value : acc * value
      }
      return finite(acc, node.op)
    }
    case "sub":
    case "div":
    case "mod": {
      const args = argList(node.args, node.op)
      if (args.length !== 2) fail(`${node.op} takes exactly 2 arguments`)
      const a = num(sub(args[0]), node.op)
      const b = num(sub(args[1]), node.op)
      if (node.op === "sub") return finite(a - b, "sub")
      if (b === 0) fail("division by zero")
      return finite(node.op === "div" ? a / b : a % b, node.op)
    }
    case "neg":
      return -num(sub(node.arg), "neg") || 0
    case "not":
      return !bool(sub(node.arg), "not")
    case "eq":
    case "neq": {
      const a = sub(node.left)
      const b = sub(node.right)
      if (typeof a !== typeof b) fail(`${node.op} compares ${typeof a} with ${typeof b}`)
      return node.op === "eq" ? a === b : a !== b
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const a = sub(node.left)
      const b = sub(node.right)
      if (typeof a !== typeof b || typeof a === "boolean") {
        fail(`${node.op} needs two numbers or two strings, got ${typeof a} and ${typeof b}`)
      }
      if (node.op === "gt") return a > b
      if (node.op === "gte") return a >= b
      if (node.op === "lt") return a < b
      return a <= b
    }
    case "and": {
      const args = argList(node.args, "and")
      for (const arg of args) if (!bool(sub(arg), "and")) return false
      return true
    }
    case "or": {
      const args = argList(node.args, "or")
      for (const arg of args) if (bool(sub(arg), "or")) return true
      return false
    }
    case "if":
      return bool(sub(node.cond), "if condition") ? sub(node.then) : sub(node.else)
    case "call":
      return callFunction(node.name, argList(node.args, "call").map(sub))
    default:
      return fail(`unknown op "${String((node as { op: unknown }).op)}"`)
  }
}

function argList(args: unknown, op: string): Expr[] {
  if (!Array.isArray(args) || args.length === 0 || args.length > ARGS_MAX) {
    fail(`${op} has invalid arguments`)
  }
  return args as Expr[]
}

function callFunction(name: MathFunction, values: Value[]): Value {
  const arity = FUNCTION_ARITY[name]
  if (!arity) fail(`unknown function "${String(name)}"`)
  if (values.length < arity[0] || values.length > arity[1]) {
    fail(
      `${name} takes ${arity[0] === arity[1] ? arity[0] : `${arity[0]}..${arity[1]}`} argument(s)`,
    )
  }
  const n = values.map((value) => num(value, name))
  switch (name) {
    case "abs":
      return Math.abs(n[0])
    case "min":
      return Math.min(...n)
    case "max":
      return Math.max(...n)
    case "round":
      return Math.round(n[0])
    case "floor":
      return Math.floor(n[0])
    case "ceil":
      return Math.ceil(n[0])
    case "sqrt":
      return finite(Math.sqrt(n[0]), "sqrt")
    case "pow":
      return finite(Math.pow(n[0], n[1]), "pow")
    case "sin":
      return finite(Math.sin(n[0]), "sin")
    case "cos":
      return finite(Math.cos(n[0]), "cos")
    case "tan":
      return finite(Math.tan(n[0]), "tan")
  }
}
