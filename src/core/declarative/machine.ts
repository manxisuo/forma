import { evaluateComputed } from "./computed"
import { evalExpr, type Env } from "./expression"
import { LIMITS } from "./limits"
import type {
  Action,
  ComputedDef,
  DeclarativeObjectDefinition,
  TransitionDef,
  Value,
} from "./types"

/** Mutable-by-copy machine store; every dispatch works on a draft and commits atomically. */
export interface MachineStore {
  currentState: string
  variables: Record<string, Value>
  parameters: Record<string, Value>
  running: boolean
  time: number
  elapsedInState: number
}

export interface MachineContext {
  definition: DeclarativeObjectDefinition
  computedOrder: readonly ComputedDef[]
}

export type EnvResult = { ok: true; env: Env } | { ok: false; error: string }

/** parameters + variables + currentState/running/elapsedInState + computed (resolved in order). */
export function buildEnv(ctx: MachineContext, store: MachineStore): EnvResult {
  const base: Record<string, Value> = {
    ...store.parameters,
    ...store.variables,
    currentState: store.currentState,
    running: store.running,
    elapsedInState: store.elapsedInState,
  }
  const computed = evaluateComputed(ctx.computedOrder, base)
  if (!computed.ok) return { ok: false, error: computed.error }
  return { ok: true, env: computed.env }
}

export type DispatchOutcome =
  | {
      status: "transitioned"
      next: MachineStore
      transitionId: string
      from: string
      to: string
      /** Events queued by `emit` actions, to be dispatched after commit. */
      emitted: string[]
    }
  | { status: "ignored"; reason: string }
  | { status: "error"; error: string }

export function transitionKey(transition: TransitionDef): string {
  return transition.id ?? `${transition.from}--${transition.event}-->${transition.to}`
}

/** Does any transition for `eventId` currently apply (state + guard)? Eval errors count as no. */
export function canDispatch(ctx: MachineContext, store: MachineStore, eventId: string): boolean {
  const envResult = buildEnv(ctx, store)
  if (!envResult.ok) return false
  return ctx.definition.transitions.some((transition) => {
    if (transition.from !== store.currentState || transition.event !== eventId) return false
    if (!transition.when) return true
    const guard = evalExpr(transition.when, envResult.env)
    return guard.ok && guard.value === true
  })
}

/**
 * Pure transactional dispatch. Finds the first transition (declaration order) matching
 * current state + event whose guard is true, runs its actions on a draft, validates the
 * resulting state (including computed values) and returns the committed copy. The input
 * store is never mutated; any failure yields `status: "error"` and the caller keeps it.
 */
export function dispatchTransition(
  ctx: MachineContext,
  store: MachineStore,
  eventId: string,
): DispatchOutcome {
  const { definition } = ctx
  if (!definition.events.some((event) => event.id === eventId)) {
    return { status: "error", error: `unknown event "${eventId}"` }
  }

  const before = buildEnv(ctx, store)
  if (!before.ok) return { status: "error", error: before.error }

  let chosen: TransitionDef | undefined
  for (const transition of definition.transitions) {
    if (transition.from !== store.currentState || transition.event !== eventId) continue
    if (transition.when) {
      const guard = evalExpr(transition.when, before.env)
      if (!guard.ok) {
        return { status: "error", error: `guard of ${transitionKey(transition)}: ${guard.error}` }
      }
      if (typeof guard.value !== "boolean") {
        return {
          status: "error",
          error: `guard of ${transitionKey(transition)} must be boolean, got ${typeof guard.value}`,
        }
      }
      if (!guard.value) continue
    }
    chosen = transition
    break
  }

  if (!chosen) {
    return {
      status: "ignored",
      reason: `no transition for "${eventId}" in "${store.currentState}"`,
    }
  }

  const draftVars: Record<string, Value> = { ...store.variables }
  const emitted: string[] = []
  const env: Record<string, Value> = { ...before.env }

  for (const [index, action] of (chosen.actions ?? []).entries()) {
    const failure = runAction(ctx, action, draftVars, env, emitted)
    if (failure) {
      return {
        status: "error",
        error: `action #${index + 1} (${action.op}) of ${transitionKey(chosen)}: ${failure}`,
      }
    }
  }

  if (emitted.length > LIMITS.maxEmitEvents) {
    return { status: "error", error: `too many emit actions (max ${LIMITS.maxEmitEvents})` }
  }

  const next: MachineStore = {
    ...store,
    currentState: chosen.to,
    variables: draftVars,
    parameters: { ...store.parameters },
    elapsedInState: 0,
  }
  const after = buildEnv(ctx, next)
  if (!after.ok) return { status: "error", error: after.error }

  return {
    status: "transitioned",
    next,
    transitionId: transitionKey(chosen),
    from: store.currentState,
    to: chosen.to,
    emitted,
  }
}

function runAction(
  ctx: MachineContext,
  action: Action,
  vars: Record<string, Value>,
  env: Record<string, Value>,
  emitted: string[],
): string | undefined {
  const { definition } = ctx

  if (action.op === "emit") {
    if (!definition.events.some((event) => event.id === action.event)) {
      return `unknown event "${action.event}"`
    }
    emitted.push(action.event)
    return undefined
  }

  if (action.op === "reset") {
    for (const [key, value] of Object.entries(definition.initial.variables)) {
      vars[key] = value
      env[key] = value
    }
    return undefined
  }

  const variable = definition.variables.find((item) => item.key === action.path)
  if (!variable) return `unknown variable "${action.path}"`

  let value: Value
  if (action.op === "set") {
    const result = evalExpr(action.value, env)
    if (!result.ok) return result.error
    value = result.value
  } else {
    if (variable.type !== "number")
      return `cannot ${action.op} non-number variable "${variable.key}"`
    const by = action.by ? evalExpr(action.by, env) : ({ ok: true, value: 1 } as const)
    if (!by.ok) return by.error
    if (typeof by.value !== "number") return `"by" must be a number`
    const current = vars[variable.key]
    if (typeof current !== "number") return `variable "${variable.key}" is not a number`
    value = action.op === "inc" ? current + by.value : current - by.value
  }

  if (typeof value !== variable.type) {
    return `variable "${variable.key}" expects ${variable.type}, got ${typeof value}`
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return `variable "${variable.key}" would become non-finite`
  }
  if (typeof value === "string" && value.length > LIMITS.maxStringLength) {
    return `string longer than ${LIMITS.maxStringLength}`
  }
  vars[variable.key] = value
  env[variable.key] = value
  return undefined
}
