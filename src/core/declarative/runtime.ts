import {
  OBJECT_SCHEMA_VERSION,
  type BehaviorDef as DescriptorBehavior,
  type ObjectDescriptor,
  type ObjectIdentity,
  type PropertyDef,
  type PropertyValue,
} from "@/core/object/descriptor"
import { generateObjectId } from "@/core/object/ids"
import { formatIssues, type ValidationIssue } from "@/core/object/validate"
import { round } from "@/shared/lib/math"
import type { Env } from "./expression"
import { LIMITS, SYSTEM_EVENTS } from "./limits"
import {
  buildEnv,
  canDispatch,
  dispatchTransition,
  type MachineContext,
  type MachineStore,
} from "./machine"
import { activeTimers, cloneTimerState, emptyTimerState, isDue, type TimerView } from "./timers"
import type {
  DeclarativeObjectDefinition,
  DeclarativeState,
  HistoryEntry,
  TimerState,
  Value,
} from "./types"
import {
  checkValueType,
  prepareDefinition,
  resolveParameters,
  validateStateAgainst,
  type ValidatedDefinition,
} from "./validate"

export interface RuntimeOptions {
  id?: string
  name?: string
  parameterOverrides?: Record<string, Value>
}

export interface DispatchResult {
  /** False only when the dispatched event itself failed (state left unchanged). */
  ok: boolean
  /** True when a transition (or system event) actually changed the object. */
  handled: boolean
  message: string
  /** Problems from emitted follow-up events (the primary change stays committed). */
  errors: string[]
}

export interface TickResult {
  ok: boolean
  /** Timer events dispatched during this tick. */
  fired: string[]
  error?: string
}

export class DeclarativeRuntimeError extends Error {
  readonly issues: ValidationIssue[]
  constructor(issues: ValidationIssue[]) {
    super(formatIssues(issues))
    this.name = "DeclarativeRuntimeError"
    this.issues = issues
  }
}

export type RuntimeCreation =
  | { ok: true; runtime: DeclarativeObjectRuntime }
  | { ok: false; issues: ValidationIssue[]; message: string }

const TIME_EPSILON = 1e-12

function failure(issues: ValidationIssue[]): {
  ok: false
  issues: ValidationIssue[]
  message: string
} {
  return { ok: false, issues, message: formatIssues(issues) }
}

function paramStep(min: number | undefined, max: number | undefined): number {
  if (min === undefined || max === undefined) return 1
  return max - min >= 20 ? 1 : 0.1
}

/**
 * Interpreter for a DeclarativeObjectDefinition. Holds mutable state, but every change
 * (dispatch, parameter write, tick) is validated on a draft and committed atomically.
 * Time only advances through tick(dt); there are no wall-clock timers, so the host's
 * SimulationClock fully controls speed, pause and tests.
 */
export class DeclarativeObjectRuntime {
  readonly id: string
  name: string
  readonly definition: DeclarativeObjectDefinition
  /** Increments after every committed change (cheap invalidation key for views). */
  version = 0
  /** Last tick/emit problem, if any. Cleared by reset(). */
  lastError: string | null = null

  private readonly ctx: MachineContext
  private store: MachineStore
  private history: HistoryEntry[]
  private timerState: TimerState
  private disposed = false

  private constructor(
    validated: ValidatedDefinition,
    state: DeclarativeState,
    identity: { id: string; name: string },
  ) {
    this.definition = validated.definition
    this.ctx = { definition: validated.definition, computedOrder: validated.computedOrder }
    this.id = identity.id
    this.name = identity.name
    this.store = {
      currentState: state.currentState,
      variables: { ...state.variables },
      parameters: { ...state.parameters },
      running: state.running,
      time: state.time,
      elapsedInState: state.elapsedInState,
    }
    this.history = state.history.map((entry) => ({ ...entry }))
    this.timerState = cloneTimerState(state.timers)
  }

  /** Create a fresh runtime from an untrusted definition. */
  static create(definition: unknown, options: RuntimeOptions = {}): RuntimeCreation {
    const prepared = prepareDefinition(definition)
    if (!prepared.ok) return failure(prepared.issues)
    const def = prepared.definition
    const state: DeclarativeState = {
      definitionId: def.definitionId,
      definition: def,
      currentState: def.initial.state,
      variables: { ...def.initial.variables },
      parameters: resolveParameters(def, options.parameterOverrides),
      running: def.initial.running ?? false,
      time: 0,
      elapsedInState: 0,
      history: [],
      timers: emptyTimerState(),
    }
    return DeclarativeObjectRuntime.build(prepared, state, {
      id: options.id ?? generateObjectId(),
      name: options.name ?? def.metadata.name,
    })
  }

  /** Restore from authoritative serialized state; re-validates definition and state. */
  static restore(input: unknown, identity?: { id?: string; name?: string }): RuntimeCreation {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return failure([{ code: "not_object", path: "state", message: "state must be an object" }])
    }
    const raw = input as Record<string, unknown>
    const prepared = prepareDefinition(raw.definition)
    if (!prepared.ok) {
      return failure(
        prepared.issues.map((issue) => ({
          ...issue,
          path: `state.definition.${issue.path}`.replace(/\.$/, ""),
        })),
      )
    }
    const issues = validateStateAgainst(prepared, raw)
    if (issues.length) return failure(issues)
    const state = { ...(raw as unknown as DeclarativeState), definition: prepared.definition }
    return DeclarativeObjectRuntime.build(prepared, state, {
      id: identity?.id ?? generateObjectId(),
      name: identity?.name ?? prepared.definition.metadata.name,
    })
  }

  private static build(
    validated: ValidatedDefinition,
    state: DeclarativeState,
    identity: { id: string; name: string },
  ): RuntimeCreation {
    const issues = validateStateAgainst(validated, state)
    if (issues.length) return failure(issues)
    const runtime = new DeclarativeObjectRuntime(validated, state, identity)
    const env = buildEnv(runtime.ctx, runtime.store)
    if (!env.ok) {
      return failure([{ code: "domain_invalid", path: "computed", message: env.error }])
    }
    return { ok: true, runtime }
  }

  // ---------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------

  get running(): boolean {
    return this.store.running
  }
  get currentState(): string {
    return this.store.currentState
  }
  get elapsedInState(): number {
    return this.store.elapsedInState
  }
  get isDisposed(): boolean {
    return this.disposed
  }

  /** Expression environment (parameters, variables, runtime keys and resolved computed). */
  getEnv(): Env {
    const env = buildEnv(this.ctx, this.store)
    if (env.ok) return env.env
    return {
      ...this.store.parameters,
      ...this.store.variables,
      currentState: this.store.currentState,
      running: this.store.running,
      elapsedInState: this.store.elapsedInState,
    }
  }

  /** Authoritative serializable state. The (frozen) definition is shared by reference. */
  getSnapshot(): DeclarativeState {
    return {
      definitionId: this.definition.definitionId,
      definition: this.definition,
      currentState: this.store.currentState,
      variables: { ...this.store.variables },
      parameters: { ...this.store.parameters },
      running: this.store.running,
      time: this.store.time,
      elapsedInState: this.store.elapsedInState,
      history: this.history.map((entry) => ({ ...entry })),
      timers: cloneTimerState(this.timerState),
    }
  }

  stateLabel(): string {
    return this.definition.states.find((s) => s.id === this.store.currentState)?.label ?? ""
  }

  /** Descriptor projection: state is authoritative, properties are derived from it. */
  toDescriptor(identity?: ObjectIdentity): ObjectDescriptor {
    const def = this.definition
    const env = this.getEnv()
    const propertyDefs: PropertyDef[] = []
    const properties: Record<string, PropertyValue> = {}
    const put = (key: string, value: Value) => {
      properties[key] = typeof value === "number" ? round(value, 3) : value
    }

    for (const param of def.parameters) {
      propertyDefs.push({
        key: param.key,
        label: param.label ?? param.key,
        type: param.type,
        ...(param.unit ? { unit: param.unit } : {}),
        ...(param.writable ? { writable: true } : {}),
        ...(param.min !== undefined ? { min: param.min } : {}),
        ...(param.max !== undefined ? { max: param.max } : {}),
        ...(param.type === "number" ? { step: paramStep(param.min, param.max) } : {}),
      })
      put(param.key, this.store.parameters[param.key])
    }
    for (const variable of def.variables) {
      propertyDefs.push({
        key: variable.key,
        label: variable.label ?? variable.key,
        type: variable.type,
      })
      put(variable.key, this.store.variables[variable.key])
    }
    for (const item of def.computed) {
      propertyDefs.push({ key: item.key, label: item.label ?? item.key, type: item.type })
      put(item.key, env[item.key])
    }
    propertyDefs.push(
      { key: "stateLabel", label: "当前状态", type: "string" },
      { key: "currentState", label: "状态 ID", type: "string" },
      { key: "running", label: "运行中", type: "boolean" },
      { key: "elapsedInState", label: "已在此状态", type: "number", unit: "s" },
    )
    put("stateLabel", this.stateLabel())
    put("currentState", this.store.currentState)
    put("running", this.store.running)
    put("elapsedInState", this.store.elapsedInState)

    const snapshot = this.getSnapshot()
    return {
      schemaVersion: OBJECT_SCHEMA_VERSION,
      id: identity?.id ?? this.id,
      objectType: "declarative",
      name: identity?.name ?? this.name,
      kind: "state-machine",
      summary: identity?.summary ?? def.metadata.description,
      structure: {
        definitionId: def.definitionId,
        states: def.states.map((s) => ({ ...s })),
        events: def.events.map((e) => ({ ...e })),
        transitions: def.transitions.map((t) => ({ from: t.from, event: t.event, to: t.to })),
      },
      propertyDefs,
      properties,
      state: { ...snapshot } as unknown as Record<string, unknown>,
      behaviors: this.behaviors(),
    }
  }

  behaviors(): DescriptorBehavior[] {
    return this.definition.behaviors.map((behavior) => {
      let enabled = true
      if (behavior.event === "$pause") enabled = this.store.running
      else if (behavior.event === "$resume") enabled = !this.store.running
      else if (!(SYSTEM_EVENTS as readonly string[]).includes(behavior.event)) {
        enabled = canDispatch(this.ctx, this.store, behavior.event)
      }
      return { id: behavior.id, label: behavior.label, enabled }
    })
  }

  // ---------------------------------------------------------------------------
  // Mutation
  // ---------------------------------------------------------------------------

  pause(): DispatchResult {
    return this.dispatch("$pause")
  }
  resume(): DispatchResult {
    return this.dispatch("$resume")
  }
  reset(): DispatchResult {
    return this.dispatch("$reset")
  }

  /**
   * External control surface for Composition: jump to a declared state without a transition.
   * Resets elapsedInState and timer progress for the new state entry. Not an LLM patch API.
   */
  forceState(stateId: string): DispatchResult {
    if (this.disposed) return this.rejected("runtime is disposed")
    if (!this.definition.states.some((s) => s.id === stateId)) {
      return this.rejected(`unknown state "${stateId}"`)
    }
    if (this.store.currentState === stateId) {
      return { ok: true, handled: false, message: `already in ${stateId}`, errors: [] }
    }
    const draft: MachineStore = {
      ...this.store,
      currentState: stateId,
      elapsedInState: 0,
    }
    const env = buildEnv(this.ctx, draft)
    if (!env.ok) return this.rejected(env.error)
    this.store = draft
    this.timerState = emptyTimerState()
    this.version += 1
    return { ok: true, handled: true, message: `forced → ${stateId}`, errors: [] }
  }

  /** Run a behavior by id: maps to its event and dispatches it. */
  invoke(behaviorId: string): DispatchResult {
    const behavior = this.definition.behaviors.find((item) => item.id === behaviorId)
    if (!behavior) return this.rejected(`unknown behavior "${behaviorId}"`)
    return this.dispatch(behavior.event)
  }

  /**
   * Write a declared variable (composition data-binding input). Validated on a draft.
   * Not an LLM patch API — used by CompositeRuntime Data Binding.
   */
  setVariable(key: string, value: Value): DispatchResult {
    if (this.disposed) return this.rejected("runtime is disposed")
    const variable = this.definition.variables.find((item) => item.key === key)
    if (!variable) return this.rejected(`unknown variable "${key}"`)
    const issues: ValidationIssue[] = []
    if (!checkValueType(value, variable.type, key, issues)) {
      return this.rejected(formatIssues(issues))
    }
    if (this.store.variables[key] === value) {
      return { ok: true, handled: false, message: `${key} unchanged`, errors: [] }
    }
    const draft: MachineStore = {
      ...this.store,
      variables: { ...this.store.variables, [key]: value },
    }
    const env = buildEnv(this.ctx, draft)
    if (!env.ok) return this.rejected(env.error)
    this.store = draft
    this.version += 1
    return { ok: true, handled: true, message: `${key} = ${value}`, errors: [] }
  }

  /** Write a writable parameter. Validated on a draft: failure leaves state unchanged. */
  setParameter(key: string, value: Value): DispatchResult {
    if (this.disposed) return this.rejected("runtime is disposed")
    const param = this.definition.parameters.find((item) => item.key === key)
    if (!param) return this.rejected(`unknown parameter "${key}"`)
    if (!param.writable) return this.rejected(`parameter "${key}" is read-only`)
    const issues: ValidationIssue[] = []
    if (!checkValueType(value, param.type, key, issues)) {
      return this.rejected(formatIssues(issues))
    }
    if (typeof value === "number") {
      if (param.min !== undefined && value < param.min) {
        return this.rejected(`${key}=${value} < min ${param.min}`)
      }
      if (param.max !== undefined && value > param.max) {
        return this.rejected(`${key}=${value} > max ${param.max}`)
      }
    }
    if (this.store.parameters[key] === value) {
      return { ok: true, handled: false, message: `${key} unchanged`, errors: [] }
    }
    const draft: MachineStore = {
      ...this.store,
      parameters: { ...this.store.parameters, [key]: value },
    }
    const env = buildEnv(this.ctx, draft)
    if (!env.ok) return this.rejected(env.error)
    this.store = draft
    this.version += 1
    return { ok: true, handled: true, message: `${key} = ${value}`, errors: [] }
  }

  /**
   * Dispatch an event (declared or system). Transactional: the transition runs on a draft
   * and either commits completely or leaves the object untouched. Events queued by `emit`
   * actions run after the commit, bounded by LIMITS.maxEmitDepth / maxEmitEvents.
   */
  dispatch(eventId: string): DispatchResult {
    if (this.disposed) return this.rejected("runtime is disposed")
    if (eventId === "$pause" || eventId === "$resume") {
      const wantRunning = eventId === "$resume"
      if (this.store.running === wantRunning) {
        return {
          ok: true,
          handled: false,
          message: wantRunning ? "already running" : "already paused",
          errors: [],
        }
      }
      this.store = { ...this.store, running: wantRunning }
      this.version += 1
      return { ok: true, handled: true, message: wantRunning ? "resumed" : "paused", errors: [] }
    }
    if (eventId === "$reset") return this.doReset()

    const errors: string[] = []
    const queue: Array<{ event: string; depth: number }> = [{ event: eventId, depth: 0 }]
    let primary: DispatchResult | undefined
    let processed = 0

    while (queue.length) {
      const item = queue.shift() as { event: string; depth: number }
      processed += 1
      if (processed > LIMITS.maxEmitEvents + 1) {
        errors.push(`emit limit of ${LIMITS.maxEmitEvents} events exceeded`)
        break
      }
      const outcome = dispatchTransition(this.ctx, this.store, item.event)
      if (outcome.status === "error") {
        if (item.depth === 0)
          primary = { ok: false, handled: false, message: outcome.error, errors }
        else errors.push(`emit "${item.event}": ${outcome.error}`)
        continue
      }
      if (outcome.status === "ignored") {
        if (item.depth === 0)
          primary = { ok: true, handled: false, message: outcome.reason, errors }
        continue
      }

      this.store = outcome.next
      this.timerState = { ...this.timerState, fired: {} }
      this.history.push({
        t: round(this.store.time, 4),
        from: outcome.from,
        to: outcome.to,
        event: item.event,
      })
      while (this.history.length > LIMITS.maxHistory) this.history.shift()
      this.version += 1
      if (item.depth === 0) {
        primary = {
          ok: true,
          handled: true,
          message: `${outcome.from} -> ${outcome.to} (${outcome.transitionId})`,
          errors,
        }
      }
      for (const emitted of outcome.emitted) {
        if (item.depth + 1 > LIMITS.maxEmitDepth) {
          errors.push(`emit "${emitted}" dropped: depth limit ${LIMITS.maxEmitDepth}`)
        } else {
          queue.push({ event: emitted, depth: item.depth + 1 })
        }
      }
    }

    if (errors.length) this.lastError = errors[errors.length - 1]
    return primary ?? { ok: true, handled: false, message: "nothing dispatched", errors }
  }

  /**
   * Advance simulated time by `dt` seconds. Time is consumed in slices up to the next timer
   * deadline, so timers fire exactly (even for large dt) and fire through dispatch().
   * A timer storm (timers re-arming without progress) aborts the tick and pauses the object.
   */
  tick(dt: number): TickResult {
    const fired: string[] = []
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return { ok: true, fired }

    let left = dt
    let iterations = 0
    for (;;) {
      iterations += 1
      if (iterations > LIMITS.maxTickIterations) {
        return this.abortTick(fired, "timer storm: timers keep firing without time progress")
      }
      const env = buildEnv(this.ctx, this.store)
      if (!env.ok) return this.abortTick(fired, env.error)
      const timers = activeTimers(
        this.definition.timers ?? [],
        this.timerState,
        env.env,
        this.store.elapsedInState,
        this.store.running,
      )
      if (!timers.ok) return this.abortTick(fired, timers.error)

      const due = timers.active.find(isDue)
      if (due) {
        this.fireTimer(due)
        fired.push(due.timer.event)
        continue
      }

      // Nothing due and no time left: done. (Checked after the due scan so a deadline that
      // lands within float error of the end of the slice still fires in this tick.)
      if (left <= TIME_EPSILON) break

      let step = left
      for (const view of timers.active) step = Math.min(step, view.remaining)
      this.advance(step, timers.active)
      left -= step
    }
    return { ok: true, fired }
  }

  /** Stop the object: further tick/dispatch calls are rejected and timer state is dropped. */
  dispose(): void {
    this.disposed = true
    this.timerState = emptyTimerState()
    this.store = { ...this.store, running: false }
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private rejected(message: string): DispatchResult {
    return { ok: false, handled: false, message, errors: [] }
  }

  private advance(step: number, active: TimerView[]): void {
    if (step <= 0 || (!this.store.running && active.length === 0)) return
    const accum = { ...this.timerState.accum }
    for (const view of active) {
      if (view.kind === "every") accum[view.timer.id] = (accum[view.timer.id] ?? 0) + step
    }
    this.timerState = { ...this.timerState, accum }
    if (this.store.running) {
      this.store = {
        ...this.store,
        elapsedInState: this.store.elapsedInState + step,
        time: this.store.time + step,
      }
    }
    this.version += 1
  }

  private fireTimer(view: TimerView): void {
    if (view.kind === "after") {
      this.timerState = {
        ...this.timerState,
        fired: { ...this.timerState.fired, [view.timer.id]: true },
      }
    } else {
      const current = this.timerState.accum[view.timer.id] ?? 0
      this.timerState = {
        ...this.timerState,
        accum: { ...this.timerState.accum, [view.timer.id]: Math.max(0, current - view.duration) },
      }
    }
    this.dispatch(view.timer.event)
  }

  private abortTick(fired: string[], error: string): TickResult {
    this.lastError = error
    this.store = { ...this.store, running: false }
    this.version += 1
    return { ok: false, fired, error }
  }

  private doReset(): DispatchResult {
    const initial = this.definition.initial
    const next: MachineStore = {
      ...this.store,
      currentState: initial.state,
      variables: { ...initial.variables },
      time: 0,
      elapsedInState: 0,
    }
    const env = buildEnv(this.ctx, next)
    if (!env.ok) return this.rejected(env.error)
    this.store = next
    this.history = []
    this.timerState = emptyTimerState()
    this.lastError = null
    this.version += 1
    return { ok: true, handled: true, message: "reset", errors: [] }
  }
}

/** Create a runtime or throw DeclarativeRuntimeError with all validation issues. */
export function createRuntime(
  definition: unknown,
  options: RuntimeOptions = {},
): DeclarativeObjectRuntime {
  const result = DeclarativeObjectRuntime.create(definition, options)
  if (!result.ok) throw new DeclarativeRuntimeError(result.issues)
  return result.runtime
}

export function tryCreateRuntime(
  definition: unknown,
  options: RuntimeOptions = {},
): RuntimeCreation {
  return DeclarativeObjectRuntime.create(definition, options)
}

/** Restore a runtime from serialized state or throw. */
export function restoreRuntime(
  state: unknown,
  identity?: { id?: string; name?: string },
): DeclarativeObjectRuntime {
  const result = DeclarativeObjectRuntime.restore(state, identity)
  if (!result.ok) throw new DeclarativeRuntimeError(result.issues)
  return result.runtime
}

export function tryRestoreRuntime(
  state: unknown,
  identity?: { id?: string; name?: string },
): RuntimeCreation {
  return DeclarativeObjectRuntime.restore(state, identity)
}
