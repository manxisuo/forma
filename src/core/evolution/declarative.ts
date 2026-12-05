import { emptyTimerState } from "@/core/declarative/timers"
import { DeclarativeObjectRuntime } from "@/core/declarative/runtime"
import type {
  DeclarativeObjectDefinition,
  DeclarativeState,
  SvgNode,
  Value,
  ValueType,
} from "@/core/declarative/types"
import { checkValueType, prepareDefinition } from "@/core/declarative/validate"
import { formatIssues, isRecord, type ValidationIssue } from "@/core/object/validate"
import type { DeclarativeSnapshot, EvolutionOp, ScenePath, SceneNodePatch } from "./types"

/**
 * Declarative evolution: ops are applied to a deep clone of the definition, the clone is
 * validated with the ordinary definition validator, and the runtime state is rematerialized
 * from the live state under a documented policy. The live object is never touched here.
 *
 * Runtime policy (see docs/phase3-notes.md):
 * - parameter values are preserved for keys that still exist (new keys get their default);
 * - currentState / elapsedInState / variables / time are preserved when the current state
 *   still exists, otherwise the object falls back to `initial.state` (elapsedInState = 0,
 *   timers reset);
 * - transition history entries that mention removed states are dropped;
 * - timer progress is kept only for timers whose definition did not change;
 * - the runtime is paused after any structural change (a patch made only of
 *   `set-parameter` ops keeps its running flag, like a slider move).
 */

export interface Identity {
  id: string
  name: string
}

export type DeclarativeResult<T> =
  { ok: true; value: T } | { ok: false; issues: ValidationIssue[]; message: string }

function fail<T>(issues: ValidationIssue[]): DeclarativeResult<T> {
  return { ok: false, issues, message: formatIssues(issues) }
}

export function snapshotDeclarative(state: DeclarativeState): DeclarativeSnapshot {
  return {
    kind: "declarative",
    definition: state.definition,
    parameters: { ...state.parameters },
  }
}

// ---------------------------------------------------------------------------
// Op application on a clone
// ---------------------------------------------------------------------------

interface OpFailure {
  code: ValidationIssue["code"]
  message: string
  sub?: string
  hint?: string
}

const fl = (code: OpFailure["code"], message: string, sub?: string, hint?: string): OpFailure => ({
  code,
  message,
  sub,
  hint,
})

const clone = <T>(value: T): T => structuredClone(value)

function zeroValue(type: ValueType): Value {
  return type === "number" ? 0 : type === "string" ? "" : false
}

function keyTaken(def: DeclarativeObjectDefinition, key: string): boolean {
  return (
    def.parameters.some((item) => item.key === key) ||
    def.variables.some((item) => item.key === key) ||
    def.computed.some((item) => item.key === key)
  )
}

function walkScene(
  node: SvgNode,
  visit: (node: SvgNode, path: ScenePath) => void,
  path: ScenePath = [],
) {
  visit(node, path)
  node.children?.forEach((child, index) => walkScene(child, visit, [...path, index]))
}

function eventUsers(def: DeclarativeObjectDefinition, id: string): string[] {
  const users: string[] = []
  for (const t of def.transitions) {
    const name = t.id ?? `${t.from}→${t.to}`
    if (t.event === id) users.push(`transition "${name}"`)
    else if (t.actions?.some((a) => a.op === "emit" && a.event === id)) {
      users.push(`transition "${name}" (emit)`)
    }
  }
  for (const b of def.behaviors) if (b.event === id) users.push(`behavior "${b.id}"`)
  for (const timer of def.timers ?? []) if (timer.event === id) users.push(`timer "${timer.id}"`)
  walkScene(def.presentation.scene, (node, path) => {
    if (node.on?.click === id) users.push(`scene node [${path.join(",")}] click`)
  })
  return users
}

function nodeAt(root: SvgNode, path: ScenePath): SvgNode | undefined {
  let node: SvgNode | undefined = root
  for (const index of path) {
    node = node?.children?.[index]
    if (!node) return undefined
  }
  return node
}

function checkPatchKeys(patch: unknown, allowed: string[], sub: string): OpFailure | undefined {
  if (!isRecord(patch)) return fl("not_object", "patch must be an object", sub)
  for (const key of Object.keys(patch)) {
    if (!allowed.includes(key)) {
      return fl(
        "unknown_field",
        `unknown patch field "${key}" (allowed: ${allowed.join(", ")})`,
        `${sub}.${key}`,
      )
    }
  }
  return undefined
}

/** Apply `null` = delete semantics for optional scalar/object fields. */
function applyOptional(target: object, patch: object, keys: string[]): void {
  const dst = target as Record<string, unknown>
  const src = patch as Record<string, unknown>
  for (const key of keys) {
    if (!(key in src) || src[key] === undefined) continue
    if (src[key] === null) delete dst[key]
    else dst[key] = clone(src[key])
  }
}

function mergeMap(
  current: Record<string, unknown> | undefined,
  patch: unknown,
  sub: string,
): { value: Record<string, unknown> | undefined } | OpFailure {
  if (!isRecord(patch)) return fl("not_object", "must be an object", sub)
  const next: Record<string, unknown> = { ...(current ?? {}) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key]
    else next[key] = clone(value)
  }
  return { value: Object.keys(next).length ? next : undefined }
}

function isFailure(value: unknown): value is OpFailure {
  return typeof value === "object" && value !== null && "message" in value && "code" in value
}

function applySceneNodePatch(node: SvgNode, patch: SceneNodePatch): OpFailure | undefined {
  const keyIssue = checkPatchKeys(
    patch,
    ["attrs", "style", "bindings", "when", "on", "text"],
    "patch",
  )
  if (keyIssue) return keyIssue
  const target = node as unknown as Record<string, unknown>
  for (const key of ["attrs", "style", "bindings"] as const) {
    if (patch[key] === undefined) continue
    const merged = mergeMap(
      node[key] as Record<string, unknown> | undefined,
      patch[key],
      `patch.${key}`,
    )
    if (isFailure(merged)) return merged
    if (merged.value) target[key] = merged.value
    else delete target[key]
  }
  if (patch.when !== undefined) {
    if (patch.when === null) delete node.when
    else node.when = clone(patch.when)
  }
  if (patch.text !== undefined) {
    if (patch.text === null) delete node.text
    else node.text = clone(patch.text)
  }
  if (patch.on !== undefined) {
    if (patch.on === null) delete node.on
    else {
      const merged = mergeMap(node.on as Record<string, unknown> | undefined, patch.on, "patch.on")
      if (isFailure(merged)) return merged
      if (merged.value) node.on = merged.value as SvgNode["on"]
      else delete node.on
    }
  }
  return undefined
}

function findIndex<T>(items: T[], pick: (item: T) => unknown, id: string): number {
  return items.findIndex((item) => pick(item) === id)
}

interface Draft {
  def: DeclarativeObjectDefinition
  params: Record<string, Value>
}

function applyOne(draft: Draft, op: EvolutionOp): OpFailure | undefined {
  const { def, params } = draft
  switch (op.op) {
    case "set-parameter": {
      const param = def.parameters.find((item) => item.key === op.key)
      if (!param) return fl("unknown_reference", `unknown parameter "${op.key}"`, "key")
      const issues: ValidationIssue[] = []
      if (!checkValueType(op.value, param.type, "value", issues)) {
        return fl(issues[0].code, issues[0].message, "value")
      }
      if (typeof op.value === "number") {
        if (param.min !== undefined && op.value < param.min) {
          return fl("out_of_range", `${op.key}=${op.value} < min ${param.min}`, "value")
        }
        if (param.max !== undefined && op.value > param.max) {
          return fl("out_of_range", `${op.key}=${op.value} > max ${param.max}`, "value")
        }
      }
      params[op.key] = op.value
      return undefined
    }
    case "add-parameter": {
      const parameter = clone(op.parameter)
      if (typeof parameter.key !== "string" || keyTaken(def, parameter.key)) {
        return fl(
          "duplicate_key",
          `key "${String(parameter.key)}" is already used`,
          "parameter.key",
        )
      }
      def.parameters.push(parameter)
      if (op.value !== undefined) params[parameter.key] = op.value
      else params[parameter.key] = parameter.default ?? zeroValue(parameter.type)
      return undefined
    }
    case "update-parameter": {
      const param = def.parameters.find((item) => item.key === op.key)
      if (!param) return fl("unknown_reference", `unknown parameter "${op.key}"`, "key")
      const bad = checkPatchKeys(
        op.patch,
        ["label", "unit", "min", "max", "default", "writable"],
        "patch",
      )
      if (bad) return bad
      applyOptional(param, op.patch, ["label", "unit", "min", "max", "default", "writable"])
      return undefined
    }
    case "remove-parameter": {
      const index = findIndex(def.parameters, (item) => item.key, op.key)
      if (index < 0) return fl("unknown_reference", `unknown parameter "${op.key}"`, "key")
      def.parameters.splice(index, 1)
      delete params[op.key]
      if (def.initial.parameters) delete def.initial.parameters[op.key]
      return undefined
    }
    case "add-state": {
      const state = clone(op.state)
      if (def.states.some((item) => item.id === state.id)) {
        return fl("duplicate_key", `state "${state.id}" already exists`, "state.id")
      }
      def.states.push(state)
      return undefined
    }
    case "update-state": {
      const state = def.states.find((item) => item.id === op.id)
      if (!state) return fl("unknown_reference", `unknown state "${op.id}"`, "id")
      if (op.label !== undefined) {
        if (typeof op.label !== "string" || !op.label.trim()) {
          return fl("invalid_type", "label must be a non-empty string", "label")
        }
        state.label = op.label
      }
      return undefined
    }
    case "remove-state": {
      const index = findIndex(def.states, (item) => item.id, op.id)
      if (index < 0) return fl("unknown_reference", `unknown state "${op.id}"`, "id")
      if (def.initial.state === op.id) {
        return fl(
          "domain_invalid",
          `"${op.id}" is the initial state`,
          "id",
          "use set-initial-state first",
        )
      }
      const users = def.transitions
        .filter((t) => t.from === op.id || t.to === op.id)
        .map((t) => t.id ?? `${t.from}→${t.to}`)
      if (users.length) {
        return fl(
          "domain_invalid",
          `state "${op.id}" is used by transitions: ${users.join(", ")}`,
          "id",
          "remove or rewire those transitions first",
        )
      }
      def.states.splice(index, 1)
      return undefined
    }
    case "set-initial-state": {
      if (!def.states.some((item) => item.id === op.id)) {
        return fl("unknown_reference", `unknown state "${op.id}"`, "id")
      }
      def.initial.state = op.id
      return undefined
    }
    case "add-event": {
      const event = clone(op.event)
      if (def.events.some((item) => item.id === event.id)) {
        return fl("duplicate_key", `event "${event.id}" already exists`, "event.id")
      }
      def.events.push(event)
      return undefined
    }
    case "remove-event": {
      const index = findIndex(def.events, (item) => item.id, op.id)
      if (index < 0) return fl("unknown_reference", `unknown event "${op.id}"`, "id")
      const users = eventUsers(def, op.id)
      if (users.length) {
        return fl(
          "domain_invalid",
          `event "${op.id}" is still used by ${users.join(", ")}`,
          "id",
          "remove or rewire those first",
        )
      }
      def.events.splice(index, 1)
      return undefined
    }
    case "add-transition": {
      const transition = clone(op.transition)
      if (
        transition.id !== undefined &&
        def.transitions.some((item) => item.id === transition.id)
      ) {
        return fl("duplicate_key", `transition "${transition.id}" already exists`, "transition.id")
      }
      for (const key of ["from", "to"] as const) {
        if (!def.states.some((item) => item.id === transition[key])) {
          return fl(
            "unknown_reference",
            `unknown state "${String(transition[key])}"`,
            `transition.${key}`,
          )
        }
      }
      if (!def.events.some((item) => item.id === transition.event)) {
        return fl(
          "unknown_reference",
          `unknown event "${String(transition.event)}"`,
          "transition.event",
        )
      }
      def.transitions.push(transition)
      return undefined
    }
    case "update-transition": {
      const transition = def.transitions.find((item) => item.id === op.id)
      if (!transition) {
        return fl(
          "unknown_reference",
          `no transition with id "${op.id}"`,
          "id",
          "only transitions that have an id can be edited",
        )
      }
      const bad = checkPatchKeys(op.patch, ["from", "to", "event", "when", "actions"], "patch")
      if (bad) return bad
      for (const key of ["from", "to", "event"] as const) {
        const value = op.patch[key]
        if (value !== undefined) {
          if (typeof value !== "string")
            return fl("invalid_type", "must be a string", `patch.${key}`)
          transition[key] = value
        }
      }
      applyOptional(transition, op.patch, ["when", "actions"])
      return undefined
    }
    case "remove-transition": {
      const index = findIndex(def.transitions, (item) => item.id, op.id)
      if (index < 0) return fl("unknown_reference", `no transition with id "${op.id}"`, "id")
      def.transitions.splice(index, 1)
      return undefined
    }
    case "add-computed": {
      const computed = clone(op.computed)
      if (typeof computed.key !== "string" || keyTaken(def, computed.key)) {
        return fl("duplicate_key", `key "${String(computed.key)}" is already used`, "computed.key")
      }
      def.computed.push(computed)
      return undefined
    }
    case "update-computed": {
      const computed = def.computed.find((item) => item.key === op.key)
      if (!computed) return fl("unknown_reference", `unknown computed "${op.key}"`, "key")
      const bad = checkPatchKeys(op.patch, ["label", "type", "expr"], "patch")
      if (bad) return bad
      if (op.patch.type !== undefined) computed.type = op.patch.type
      if (op.patch.expr !== undefined) computed.expr = clone(op.patch.expr)
      applyOptional(computed, op.patch, ["label"])
      return undefined
    }
    case "remove-computed": {
      const index = findIndex(def.computed, (item) => item.key, op.key)
      if (index < 0) return fl("unknown_reference", `unknown computed "${op.key}"`, "key")
      def.computed.splice(index, 1)
      return undefined
    }
    case "add-behavior": {
      const behavior = clone(op.behavior)
      if (def.behaviors.some((item) => item.id === behavior.id)) {
        return fl("duplicate_key", `behavior "${behavior.id}" already exists`, "behavior.id")
      }
      def.behaviors.push(behavior)
      return undefined
    }
    case "update-behavior": {
      const behavior = def.behaviors.find((item) => item.id === op.id)
      if (!behavior) return fl("unknown_reference", `unknown behavior "${op.id}"`, "id")
      const bad = checkPatchKeys(op.patch, ["label", "event"], "patch")
      if (bad) return bad
      if (op.patch.label !== undefined) behavior.label = op.patch.label
      if (op.patch.event !== undefined) behavior.event = op.patch.event
      return undefined
    }
    case "remove-behavior": {
      const index = findIndex(def.behaviors, (item) => item.id, op.id)
      if (index < 0) return fl("unknown_reference", `unknown behavior "${op.id}"`, "id")
      def.behaviors.splice(index, 1)
      return undefined
    }
    case "add-timer": {
      const timer = clone(op.timer)
      def.timers ??= []
      if (def.timers.some((item) => item.id === timer.id)) {
        return fl("duplicate_key", `timer "${timer.id}" already exists`, "timer.id")
      }
      def.timers.push(timer)
      return undefined
    }
    case "update-timer": {
      const timer = def.timers?.find((item) => item.id === op.id)
      if (!timer) return fl("unknown_reference", `unknown timer "${op.id}"`, "id")
      const bad = checkPatchKeys(
        op.patch,
        ["event", "every", "after", "while", "pauseAware"],
        "patch",
      )
      if (bad) return bad
      if (op.patch.event !== undefined) timer.event = op.patch.event
      applyOptional(timer, op.patch, ["every", "after", "while", "pauseAware"])
      return undefined
    }
    case "remove-timer": {
      const index = def.timers ? findIndex(def.timers, (item) => item.id, op.id) : -1
      if (index < 0 || !def.timers) return fl("unknown_reference", `unknown timer "${op.id}"`, "id")
      def.timers.splice(index, 1)
      if (def.timers.length === 0) delete def.timers
      return undefined
    }
    case "update-presentation": {
      def.presentation = { scene: clone(op.scene) }
      return undefined
    }
    case "add-scene-node": {
      const parent = nodeAt(def.presentation.scene, op.parentPath)
      if (!parent)
        return fl(
          "unknown_reference",
          `no scene node at [${op.parentPath.join(",")}]`,
          "parentPath",
        )
      parent.children ??= []
      const index = op.index ?? parent.children.length
      if (index > parent.children.length) {
        return fl("out_of_range", `index ${index} > child count ${parent.children.length}`, "index")
      }
      parent.children.splice(index, 0, clone(op.node))
      return undefined
    }
    case "update-scene-node": {
      const node = nodeAt(def.presentation.scene, op.path)
      if (!node) return fl("unknown_reference", `no scene node at [${op.path.join(",")}]`, "path")
      return applySceneNodePatch(node, op.patch)
    }
    case "remove-scene-node": {
      if (op.path.length === 0)
        return fl("domain_invalid", "the scene root cannot be removed", "path")
      const parent = nodeAt(def.presentation.scene, op.path.slice(0, -1))
      const index = op.path[op.path.length - 1]
      if (!parent?.children?.[index]) {
        return fl("unknown_reference", `no scene node at [${op.path.join(",")}]`, "path")
      }
      parent.children.splice(index, 1)
      if (parent.children.length === 0) delete parent.children
      return undefined
    }
    case "set-property":
      return fl(
        "unsupported_schema",
        "set-property only applies to built-in objects",
        "op",
        "use set-parameter for declarative objects",
      )
  }
}

export interface AppliedDefinition {
  definition: DeclarativeObjectDefinition
  parameters: Record<string, Value>
  /** False when every op was a plain `set-parameter`. */
  structural: boolean
}

/** Apply ops to clones of the definition / parameters and validate the result. */
export function applyOpsToDefinition(
  baseDefinition: DeclarativeObjectDefinition,
  baseParameters: Record<string, Value>,
  ops: EvolutionOp[],
): DeclarativeResult<AppliedDefinition> {
  const draft: Draft = { def: clone(baseDefinition), params: { ...baseParameters } }
  let structural = false

  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index]
    const failure = applyOne(draft, op)
    if (failure) {
      return fail([
        {
          code: failure.code,
          path: `patch.ops[${index}]${failure.sub ? `.${failure.sub}` : ""}`,
          message: `${op.op}: ${failure.message}`,
          ...(failure.hint ? { hint: failure.hint } : {}),
        },
      ])
    }
    if (op.op !== "set-parameter") structural = true
  }

  // Reconcile parameter values with the declared parameters.
  const parameters: Record<string, Value> = {}
  for (const param of draft.def.parameters) {
    parameters[param.key] =
      param.key in draft.params ? draft.params[param.key] : (param.default ?? zeroValue(param.type))
  }

  const prepared = prepareDefinition(draft.def)
  if (!prepared.ok) {
    return fail(
      prepared.issues.map((issue) => ({
        ...issue,
        path: `candidate.${issue.path}`.replace(/\.$/, ""),
      })),
    )
  }
  return { ok: true, value: { definition: prepared.definition, parameters, structural } }
}

// ---------------------------------------------------------------------------
// Runtime rematerialization
// ---------------------------------------------------------------------------

/**
 * Build a runtime state for `definition` from the live state following the policy above,
 * then validate it through the real runtime restore path.
 */
export function rematerialize(
  live: DeclarativeState,
  identity: Identity,
  definition: DeclarativeObjectDefinition,
  parameters: Record<string, Value>,
  options: { running: boolean },
): DeclarativeResult<DeclarativeState> {
  const stateIds = new Set(definition.states.map((state) => state.id))
  const keepState = stateIds.has(live.currentState)

  const variables: Record<string, Value> = {}
  for (const variable of definition.variables) {
    const current = live.variables[variable.key]
    variables[variable.key] =
      current !== undefined && typeof current === variable.type
        ? current
        : (definition.initial.variables[variable.key] ?? zeroValue(variable.type))
  }

  const timers = emptyTimerState()
  if (keepState) {
    const before = new Map(
      (live.definition.timers ?? []).map((timer) => [timer.id, JSON.stringify(timer)]),
    )
    for (const timer of definition.timers ?? []) {
      if (before.get(timer.id) !== JSON.stringify(timer)) continue
      if (timer.id in live.timers.fired) timers.fired[timer.id] = live.timers.fired[timer.id]
      if (timer.id in live.timers.accum) timers.accum[timer.id] = live.timers.accum[timer.id]
    }
  }

  const candidate: DeclarativeState = {
    definitionId: definition.definitionId,
    definition,
    currentState: keepState ? live.currentState : definition.initial.state,
    variables,
    parameters: { ...parameters },
    running: options.running,
    time: live.time,
    elapsedInState: keepState ? live.elapsedInState : 0,
    history: live.history
      .filter((entry) => stateIds.has(entry.from) && stateIds.has(entry.to))
      .map((entry) => ({ ...entry })),
    timers,
  }

  const restored = DeclarativeObjectRuntime.restore(candidate, identity)
  if (!restored.ok) {
    return fail(restored.issues.map((issue) => ({ ...issue, path: `candidate.${issue.path}` })))
  }
  const state = restored.runtime.getSnapshot()
  restored.runtime.dispose()
  return { ok: true, value: state }
}

export interface DeclarativeEvolved {
  before: DeclarativeSnapshot
  after: DeclarativeSnapshot
  state: DeclarativeState
}

export function evolveDeclarative(
  live: DeclarativeState,
  identity: Identity,
  ops: EvolutionOp[],
): DeclarativeResult<DeclarativeEvolved> {
  const applied = applyOpsToDefinition(live.definition, live.parameters, ops)
  if (!applied.ok) return applied
  const { definition, parameters, structural } = applied.value
  const next = rematerialize(live, identity, definition, parameters, {
    running: structural ? false : live.running,
  })
  if (!next.ok) return next
  return {
    ok: true,
    value: {
      before: snapshotDeclarative(live),
      after: snapshotDeclarative(next.value),
      state: next.value,
    },
  }
}

/** Restore a stored snapshot onto the live state (undo / redo). Full validation included. */
export function restoreDeclarativeSnapshot(
  live: DeclarativeState,
  identity: Identity,
  snapshot: DeclarativeSnapshot,
): DeclarativeResult<DeclarativeState> {
  const prepared = prepareDefinition(snapshot.definition)
  if (!prepared.ok) {
    return fail(prepared.issues.map((issue) => ({ ...issue, path: `snapshot.${issue.path}` })))
  }
  const sameDefinition = JSON.stringify(prepared.definition) === JSON.stringify(live.definition)
  return rematerialize(live, identity, prepared.definition, snapshot.parameters, {
    running: sameDefinition ? live.running : false,
  })
}
