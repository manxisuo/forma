import { collectVars, evalExpr, type Env } from "./expression"
import type { ComputedDef, Value } from "./types"

export type OrderResult = { ok: true; order: ComputedDef[] } | { ok: false; cycle: string[] }

/**
 * Dependency order for computed values (Kahn's algorithm, declaration order breaks ties).
 * On a cycle, `cycle` lists the computed keys that could not be resolved.
 */
export function orderComputed(defs: readonly ComputedDef[]): OrderResult {
  const keys = new Set(defs.map((def) => def.key))
  const deps = new Map<string, Set<string>>()
  for (const def of defs) {
    deps.set(def.key, new Set(collectVars(def.expr).filter((name) => keys.has(name))))
  }

  const order: ComputedDef[] = []
  const done = new Set<string>()
  let progressed = true
  while (order.length < defs.length && progressed) {
    progressed = false
    for (const def of defs) {
      if (done.has(def.key)) continue
      const ready = [...(deps.get(def.key) ?? [])].every((dep) => done.has(dep))
      if (ready) {
        done.add(def.key)
        order.push(def)
        progressed = true
      }
    }
  }

  if (order.length < defs.length) {
    return { ok: false, cycle: defs.filter((def) => !done.has(def.key)).map((def) => def.key) }
  }
  return { ok: true, order }
}

export type ComputedResult =
  { ok: true; values: Record<string, Value>; env: Env } | { ok: false; error: string }

/**
 * Evaluate computed values in dependency order on top of `base`.
 * Each value is checked against its declared type; any failure fails the whole pass.
 */
export function evaluateComputed(order: readonly ComputedDef[], base: Env): ComputedResult {
  const values: Record<string, Value> = {}
  const env: Record<string, Value> = { ...base }
  for (const def of order) {
    const result = evalExpr(def.expr, env)
    if (!result.ok) return { ok: false, error: `computed "${def.key}": ${result.error}` }
    if (typeof result.value !== def.type) {
      return {
        ok: false,
        error: `computed "${def.key}": expected ${def.type}, got ${typeof result.value}`,
      }
    }
    values[def.key] = result.value
    env[def.key] = result.value
  }
  return { ok: true, values, env }
}
