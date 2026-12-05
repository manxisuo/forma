import { formatIssues, type ValidationIssue } from "@/core/object/validate"
import { orderComputed } from "./computed"
import { validateExpr } from "./expression"
import {
  DEFINITION_ID_PATTERN,
  FORBIDDEN_KEYS,
  IDENTIFIER_PATTERN,
  LIMITS,
  RESERVED_KEYS,
  SYSTEM_EVENTS,
} from "./limits"
import { validateScene } from "./svg/validate"
import type { ComputedDef, DeclarativeObjectDefinition, Value, ValueType } from "./types"

const VALUE_TYPES: readonly ValueType[] = ["number", "string", "boolean"]
const ACTION_OPS = ["set", "inc", "dec", "emit", "reset"] as const

const TOP_LEVEL_KEYS = new Set([
  "schemaVersion",
  "definitionId",
  "metadata",
  "parameters",
  "variables",
  "states",
  "initial",
  "computed",
  "events",
  "transitions",
  "behaviors",
  "timers",
  "presentation",
])

export interface ValidatedDefinition {
  definition: DeclarativeObjectDefinition
  computedOrder: ComputedDef[]
}

export type DefinitionValidation =
  ({ ok: true } & ValidatedDefinition) | { ok: false; issues: ValidationIssue[]; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function zeroValue(type: ValueType): Value {
  return type === "number" ? 0 : type === "string" ? "" : false
}

/** Value conforms to a declared type (finite numbers, bounded strings). */
export function checkValueType(
  value: unknown,
  type: ValueType,
  path: string,
  issues: ValidationIssue[],
): value is Value {
  if (type === "number") {
    if (typeof value !== "number") {
      issues.push({ code: "type_mismatch", path, message: `expected number, got ${typeof value}` })
      return false
    }
    if (!Number.isFinite(value)) {
      issues.push({ code: "non_finite", path, message: "number must be finite" })
      return false
    }
    return true
  }
  if (type === "boolean") {
    if (typeof value !== "boolean") {
      issues.push({ code: "type_mismatch", path, message: `expected boolean, got ${typeof value}` })
      return false
    }
    return true
  }
  if (typeof value !== "string") {
    issues.push({ code: "type_mismatch", path, message: `expected string, got ${typeof value}` })
    return false
  }
  if (value.length > LIMITS.maxStringLength) {
    issues.push({
      code: "limit_exceeded",
      path,
      message: `string longer than ${LIMITS.maxStringLength}`,
    })
    return false
  }
  return true
}

function requireString(
  source: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
  optional = false,
): string | undefined {
  const value = source[key]
  if (value === undefined && optional) return undefined
  if (typeof value !== "string" || !value.trim()) {
    issues.push({
      code: "missing_field",
      path: `${path}.${key}`,
      message: "required non-empty string",
    })
    return undefined
  }
  if (value.length > LIMITS.maxStringLength) {
    issues.push({
      code: "limit_exceeded",
      path: `${path}.${key}`,
      message: `string longer than ${LIMITS.maxStringLength}`,
    })
  }
  return value
}

function optionalLabel(
  source: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
): void {
  if (source.label !== undefined) requireString(source, "label", path, issues)
}

function checkIdentifier(value: unknown, path: string, issues: ValidationIssue[]): value is string {
  if (typeof value !== "string" || !value) {
    issues.push({ code: "missing_field", path, message: "required identifier string" })
    return false
  }
  if (
    value.length > LIMITS.maxIdentifierLength ||
    !IDENTIFIER_PATTERN.test(value) ||
    (FORBIDDEN_KEYS as readonly string[]).includes(value)
  ) {
    issues.push({
      code: "invalid_id",
      path,
      message: `"${value.slice(0, 50)}" is not a valid identifier`,
      hint: `letters, digits and _ only, not starting with a digit, max ${LIMITS.maxIdentifierLength} chars`,
    })
    return false
  }
  return true
}

function checkArray(
  source: Record<string, unknown>,
  key: string,
  max: number,
  issues: ValidationIssue[],
  optional = false,
): unknown[] {
  const value = source[key]
  if (value === undefined && optional) return []
  if (!Array.isArray(value)) {
    issues.push({ code: "invalid_type", path: key, message: "must be an array" })
    return []
  }
  if (value.length > max) {
    issues.push({
      code: "limit_exceeded",
      path: key,
      message: `${value.length} entries exceeds the limit of ${max}`,
    })
    return []
  }
  return value
}

/**
 * Full validation of an untrusted definition: shape, unique ids, references, expression
 * and scene safety, computed cycles and every resource limit. Never throws.
 */
export function validateDefinition(input: unknown): DefinitionValidation {
  const issues: ValidationIssue[] = []
  const fail = (): DefinitionValidation => ({ ok: false, issues, message: formatIssues(issues) })

  if (!isRecord(input)) {
    issues.push({ code: "not_object", path: "", message: "definition must be an object" })
    return fail()
  }

  try {
    const size = JSON.stringify(input).length
    if (size > LIMITS.maxDefinitionBytes) {
      issues.push({
        code: "limit_exceeded",
        path: "",
        message: `definition is ${size} bytes, limit is ${LIMITS.maxDefinitionBytes}`,
      })
      return fail()
    }
  } catch {
    issues.push({ code: "invalid_type", path: "", message: "definition must be plain JSON data" })
    return fail()
  }

  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      issues.push({ code: "unknown_field", path: key, message: `unknown field "${key}"` })
    }
  }
  if (input.schemaVersion !== 1) {
    issues.push({
      code: "unsupported_schema",
      path: "schemaVersion",
      message: `expected 1, got ${String(input.schemaVersion)}`,
    })
  }
  const definitionId = requireString(input, "definitionId", "", issues)
  if (definitionId !== undefined && !DEFINITION_ID_PATTERN.test(definitionId)) {
    issues.push({
      code: "invalid_id",
      path: "definitionId",
      message: "definitionId must be alphanumeric with optional . _ : -",
    })
  }

  if (!isRecord(input.metadata)) {
    issues.push({ code: "invalid_type", path: "metadata", message: "must be an object" })
  } else {
    requireString(input.metadata, "name", "metadata", issues)
    requireString(input.metadata, "description", "metadata", issues)
    requireString(input.metadata, "category", "metadata", issues, true)
  }

  // --- parameters / variables / computed keys share one namespace ---
  const names = new Map<string, string>()
  const declare = (key: unknown, path: string, kind: string): boolean => {
    if (!checkIdentifier(key, path, issues)) return false
    if ((RESERVED_KEYS as readonly string[]).includes(key)) {
      issues.push({
        code: "invalid_id",
        path,
        message: `"${key}" is reserved by the runtime`,
        hint: `reserved: ${RESERVED_KEYS.join(", ")}`,
      })
      return false
    }
    if (names.has(key)) {
      issues.push({
        code: "duplicate_key",
        path,
        message: `"${key}" is already declared as a ${names.get(key)}`,
      })
      return false
    }
    names.set(key, kind)
    return true
  }

  const parameters = checkArray(input, "parameters", LIMITS.maxParameters, issues)
  const paramTypes = new Map<string, ValueType>()
  parameters.forEach((param, index) => {
    const path = `parameters[${index}]`
    if (!isRecord(param)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    const valid = declare(param.key, `${path}.key`, "parameter")
    const type = param.type
    if (!VALUE_TYPES.includes(type as ValueType)) {
      issues.push({
        code: "invalid_type",
        path: `${path}.type`,
        message: "must be number | string | boolean",
      })
      return
    }
    optionalLabel(param, path, issues)
    if (param.unit !== undefined) requireString(param, "unit", path, issues)
    if (param.writable !== undefined && typeof param.writable !== "boolean") {
      issues.push({ code: "invalid_type", path: `${path}.writable`, message: "must be boolean" })
    }
    const isNumber = type === "number"
    for (const bound of ["min", "max"] as const) {
      if (param[bound] === undefined) continue
      if (!isNumber) {
        issues.push({
          code: "invalid_type",
          path: `${path}.${bound}`,
          message: "only for number parameters",
        })
      } else if (!isFiniteNumber(param[bound])) {
        issues.push({
          code: "invalid_type",
          path: `${path}.${bound}`,
          message: "must be a finite number",
        })
      }
    }
    if (
      isFiniteNumber(param.min) &&
      isFiniteNumber(param.max) &&
      (param.min as number) > (param.max as number)
    ) {
      issues.push({ code: "out_of_range", path, message: "min cannot be greater than max" })
    }
    if (
      param.writable === true &&
      isNumber &&
      (param.min === undefined || param.max === undefined)
    ) {
      issues.push({
        code: "missing_field",
        path,
        message: "writable number parameters need both min and max",
      })
    }
    const fallback = param.default === undefined ? zeroValue(type as ValueType) : param.default
    if (checkValueType(fallback, type as ValueType, `${path}.default`, issues)) {
      checkRange(param, fallback, `${path}.default`, issues)
    }
    if (valid) paramTypes.set(param.key as string, type as ValueType)
  })

  const variables = checkArray(input, "variables", LIMITS.maxVariables, issues)
  const varTypes = new Map<string, ValueType>()
  variables.forEach((variable, index) => {
    const path = `variables[${index}]`
    if (!isRecord(variable)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    const valid = declare(variable.key, `${path}.key`, "variable")
    if (!VALUE_TYPES.includes(variable.type as ValueType)) {
      issues.push({
        code: "invalid_type",
        path: `${path}.type`,
        message: "must be number | string | boolean",
      })
      return
    }
    optionalLabel(variable, path, issues)
    if (valid) varTypes.set(variable.key as string, variable.type as ValueType)
  })

  const computedList = checkArray(input, "computed", LIMITS.maxComputed, issues)
  computedList.forEach((item, index) => {
    const path = `computed[${index}]`
    if (!isRecord(item)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    declare(item.key, `${path}.key`, "computed value")
    if (!VALUE_TYPES.includes(item.type as ValueType)) {
      issues.push({
        code: "invalid_type",
        path: `${path}.type`,
        message: "must be number | string | boolean",
      })
    }
    optionalLabel(item, path, issues)
  })

  const scope = new Set<string>([...names.keys(), ...RESERVED_KEYS])
  // `stateLabel` is a property projection only, not an expression variable.
  scope.delete("stateLabel")

  computedList.forEach((item, index) => {
    if (isRecord(item)) validateExpr(item.expr, `computed[${index}].expr`, scope, issues)
  })

  // --- states / events ---
  const states = checkArray(input, "states", LIMITS.maxStates, issues)
  const stateIds = new Set<string>()
  if (Array.isArray(input.states) && input.states.length === 0) {
    issues.push({
      code: "missing_field",
      path: "states",
      message: "at least one state is required",
    })
  }
  states.forEach((state, index) => {
    const path = `states[${index}]`
    if (!isRecord(state)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    if (checkIdentifier(state.id, `${path}.id`, issues)) {
      if (stateIds.has(state.id as string)) {
        issues.push({
          code: "duplicate_key",
          path: `${path}.id`,
          message: `duplicate state "${String(state.id)}"`,
        })
      }
      stateIds.add(state.id as string)
    }
    requireString(state, "label", path, issues)
  })

  const events = checkArray(input, "events", LIMITS.maxEvents, issues)
  const eventIds = new Set<string>()
  events.forEach((event, index) => {
    const path = `events[${index}]`
    if (!isRecord(event)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    if (checkIdentifier(event.id, `${path}.id`, issues)) {
      if (eventIds.has(event.id as string)) {
        issues.push({
          code: "duplicate_key",
          path: `${path}.id`,
          message: `duplicate event "${String(event.id)}"`,
        })
      }
      eventIds.add(event.id as string)
    }
    requireString(event, "label", path, issues)
  })

  // --- initial ---
  if (!isRecord(input.initial)) {
    issues.push({ code: "invalid_type", path: "initial", message: "must be an object" })
  } else {
    const initial = input.initial
    if (typeof initial.state !== "string" || !stateIds.has(initial.state)) {
      issues.push({
        code: "unknown_reference",
        path: "initial.state",
        message: `initial state ${JSON.stringify(initial.state)} is not declared`,
      })
    }
    if (!isRecord(initial.variables)) {
      issues.push({ code: "invalid_type", path: "initial.variables", message: "must be an object" })
    } else {
      for (const key of Object.keys(initial.variables)) {
        if (!varTypes.has(key)) {
          issues.push({
            code: "unknown_reference",
            path: `initial.variables.${key}`,
            message: `unknown variable "${key}"`,
          })
        }
      }
      for (const [key, type] of varTypes) {
        if (!(key in initial.variables)) {
          issues.push({
            code: "missing_field",
            path: `initial.variables.${key}`,
            message: "every variable needs an initial value",
          })
        } else {
          checkValueType(initial.variables[key], type, `initial.variables.${key}`, issues)
        }
      }
    }
    if (initial.parameters !== undefined) {
      if (!isRecord(initial.parameters)) {
        issues.push({
          code: "invalid_type",
          path: "initial.parameters",
          message: "must be an object",
        })
      } else {
        const paramDefs = new Map(
          parameters.filter(isRecord).map((param) => [param.key as string, param] as const),
        )
        for (const [key, value] of Object.entries(initial.parameters)) {
          const def = paramDefs.get(key)
          if (!def) {
            issues.push({
              code: "unknown_reference",
              path: `initial.parameters.${key}`,
              message: `unknown parameter "${key}"`,
            })
          } else if (
            checkValueType(value, def.type as ValueType, `initial.parameters.${key}`, issues)
          ) {
            checkRange(def, value, `initial.parameters.${key}`, issues)
          }
        }
      }
    }
    if (initial.running !== undefined && typeof initial.running !== "boolean") {
      issues.push({ code: "invalid_type", path: "initial.running", message: "must be boolean" })
    }
  }

  // --- transitions ---
  const transitions = checkArray(input, "transitions", LIMITS.maxTransitions, issues)
  const transitionIds = new Set<string>()
  transitions.forEach((transition, index) => {
    const path = `transitions[${index}]`
    if (!isRecord(transition)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    if (transition.id !== undefined) {
      if (typeof transition.id !== "string" || !transition.id) {
        issues.push({
          code: "invalid_type",
          path: `${path}.id`,
          message: "must be a non-empty string",
        })
      } else if (transitionIds.has(transition.id)) {
        issues.push({
          code: "duplicate_key",
          path: `${path}.id`,
          message: `duplicate transition "${transition.id}"`,
        })
      } else {
        transitionIds.add(transition.id)
      }
    }
    for (const key of ["from", "to"] as const) {
      if (typeof transition[key] !== "string" || !stateIds.has(transition[key] as string)) {
        issues.push({
          code: "unknown_reference",
          path: `${path}.${key}`,
          message: `state ${JSON.stringify(transition[key])} is not declared`,
        })
      }
    }
    if (typeof transition.event !== "string" || !eventIds.has(transition.event)) {
      issues.push({
        code: "unknown_reference",
        path: `${path}.event`,
        message: `event ${JSON.stringify(transition.event)} is not declared`,
      })
    }
    if (transition.when !== undefined) validateExpr(transition.when, `${path}.when`, scope, issues)
    if (transition.actions !== undefined) {
      if (!Array.isArray(transition.actions)) {
        issues.push({ code: "invalid_type", path: `${path}.actions`, message: "must be an array" })
      } else if (transition.actions.length > LIMITS.maxActionsPerTransition) {
        issues.push({
          code: "limit_exceeded",
          path: `${path}.actions`,
          message: `more than ${LIMITS.maxActionsPerTransition} actions`,
        })
      } else {
        transition.actions.forEach((action, actionIndex) =>
          validateAction(
            action,
            `${path}.actions[${actionIndex}]`,
            varTypes,
            eventIds,
            scope,
            issues,
          ),
        )
      }
    }
  })

  // --- behaviors ---
  const behaviors = checkArray(input, "behaviors", LIMITS.maxBehaviors, issues)
  const behaviorIds = new Set<string>()
  const clickable = new Set<string>([...eventIds, ...SYSTEM_EVENTS])
  behaviors.forEach((behavior, index) => {
    const path = `behaviors[${index}]`
    if (!isRecord(behavior)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    if (checkIdentifier(behavior.id, `${path}.id`, issues)) {
      if (behaviorIds.has(behavior.id as string)) {
        issues.push({
          code: "duplicate_key",
          path: `${path}.id`,
          message: `duplicate behavior "${String(behavior.id)}"`,
        })
      }
      behaviorIds.add(behavior.id as string)
    }
    requireString(behavior, "label", path, issues)
    if (typeof behavior.event !== "string" || !clickable.has(behavior.event)) {
      issues.push({
        code: "unknown_reference",
        path: `${path}.event`,
        message: `event ${JSON.stringify(behavior.event)} is not declared`,
        hint: `declared events or system events (${SYSTEM_EVENTS.join(", ")})`,
      })
    }
  })

  // --- timers ---
  const timers = checkArray(input, "timers", LIMITS.maxTimers, issues, true)
  const timerIds = new Set<string>()
  timers.forEach((timer, index) => {
    const path = `timers[${index}]`
    if (!isRecord(timer)) {
      issues.push({ code: "invalid_type", path, message: "must be an object" })
      return
    }
    if (checkIdentifier(timer.id, `${path}.id`, issues)) {
      if (timerIds.has(timer.id as string)) {
        issues.push({
          code: "duplicate_key",
          path: `${path}.id`,
          message: `duplicate timer "${String(timer.id)}"`,
        })
      }
      timerIds.add(timer.id as string)
    }
    if (typeof timer.event !== "string" || !eventIds.has(timer.event)) {
      issues.push({
        code: "unknown_reference",
        path: `${path}.event`,
        message: `event ${JSON.stringify(timer.event)} is not declared`,
      })
    }
    const hasAfter = timer.after !== undefined
    const hasEvery = timer.every !== undefined
    if (hasAfter === hasEvery) {
      issues.push({ code: "invalid_type", path, message: "set exactly one of `after` or `every`" })
    }
    if (hasAfter) validateExpr(timer.after, `${path}.after`, scope, issues)
    if (hasEvery) validateExpr(timer.every, `${path}.every`, scope, issues)
    if (timer.while !== undefined) validateExpr(timer.while, `${path}.while`, scope, issues)
    if (timer.pauseAware !== undefined && typeof timer.pauseAware !== "boolean") {
      issues.push({ code: "invalid_type", path: `${path}.pauseAware`, message: "must be boolean" })
    }
    if (timer.pauseAware === false && hasAfter) {
      issues.push({
        code: "invalid_type",
        path: `${path}.pauseAware`,
        message: "pauseAware=false is only supported for `every` timers",
      })
    }
  })

  // --- presentation ---
  if (!isRecord(input.presentation)) {
    issues.push({ code: "invalid_type", path: "presentation", message: "must be an object" })
  } else {
    for (const key of Object.keys(input.presentation)) {
      if (key !== "scene") {
        issues.push({
          code: "unknown_field",
          path: `presentation.${key}`,
          message: "unknown field",
        })
      }
    }
    validateScene(
      input.presentation.scene,
      "presentation.scene",
      { names: scope, eventIds: clickable },
      issues,
    )
  }

  // --- computed dependency order (only when everything else is structurally sound) ---
  let computedOrder: ComputedDef[] = []
  if (issues.length === 0) {
    const ordered = orderComputed(input.computed as ComputedDef[])
    if (!ordered.ok) {
      issues.push({
        code: "cycle_detected",
        path: "computed",
        message: `computed values depend on each other in a cycle: ${ordered.cycle.join(", ")}`,
      })
    } else {
      computedOrder = ordered.order
    }
  }

  if (issues.length) return fail()
  return {
    ok: true,
    definition: input as unknown as DeclarativeObjectDefinition,
    computedOrder,
  }
}

function checkRange(
  def: Record<string, unknown>,
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  if (typeof value !== "number") return
  if (isFiniteNumber(def.min) && value < def.min) {
    issues.push({ code: "out_of_range", path, message: `value ${value} < min ${def.min}` })
  }
  if (isFiniteNumber(def.max) && value > def.max) {
    issues.push({ code: "out_of_range", path, message: `value ${value} > max ${def.max}` })
  }
}

function validateAction(
  action: unknown,
  path: string,
  varTypes: ReadonlyMap<string, ValueType>,
  eventIds: ReadonlySet<string>,
  scope: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  if (!isRecord(action) || !(ACTION_OPS as readonly string[]).includes(action.op as string)) {
    issues.push({
      code: "invalid_type",
      path,
      message: `action op must be one of ${ACTION_OPS.join(", ")}`,
    })
    return
  }
  const op = action.op as (typeof ACTION_OPS)[number]
  if (op === "reset") return
  if (op === "emit") {
    if (typeof action.event !== "string" || !eventIds.has(action.event)) {
      issues.push({
        code: "unknown_reference",
        path: `${path}.event`,
        message: `event ${JSON.stringify(action.event)} is not declared`,
      })
    }
    return
  }
  const type = typeof action.path === "string" ? varTypes.get(action.path) : undefined
  if (!type) {
    issues.push({
      code: "unknown_reference",
      path: `${path}.path`,
      message: `${JSON.stringify(action.path)} is not a declared variable`,
      hint: "actions can only change variables, not parameters or computed values",
    })
  } else if (op !== "set" && type !== "number") {
    issues.push({
      code: "type_mismatch",
      path: `${path}.path`,
      message: `${op} needs a number variable`,
    })
  }
  if (op === "set") validateExpr(action.value, `${path}.value`, scope, issues)
  else if (action.by !== undefined) validateExpr(action.by, `${path}.by`, scope, issues)
}

const prepared = new WeakMap<object, ValidatedDefinition>()

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

/**
 * Validate, then deep-clone and freeze: the returned definition is immutable and cached by
 * identity, so passing it (or state that embeds it) back in skips re-validation.
 */
export function prepareDefinition(input: unknown): DefinitionValidation {
  if (typeof input === "object" && input !== null) {
    const hit = prepared.get(input)
    if (hit) return { ok: true, ...hit }
  }
  const result = validateDefinition(input)
  if (!result.ok) return result
  const frozen = deepFreeze(structuredClone(result.definition))
  const ordered = orderComputed(frozen.computed)
  const entry: ValidatedDefinition = {
    definition: frozen,
    computedOrder: ordered.ok ? ordered.order : [],
  }
  prepared.set(frozen, entry)
  return { ok: true, ...entry }
}

/** Initial parameter values: definition defaults, then initial.parameters, then overrides. */
export function resolveParameters(
  definition: DeclarativeObjectDefinition,
  overrides: Record<string, Value> = {},
): Record<string, Value> {
  const values: Record<string, Value> = {}
  for (const param of definition.parameters) {
    values[param.key] = param.default ?? zeroValue(param.type)
  }
  Object.assign(values, definition.initial.parameters ?? {}, overrides)
  return values
}

/**
 * Validate a runtime state against its (already validated) definition. Used on restore:
 * the state is authoritative, so every field is re-checked here.
 */
export function validateStateAgainst(
  validated: ValidatedDefinition,
  input: unknown,
  basePath = "state",
): ValidationIssue[] {
  const { definition } = validated
  const issues: ValidationIssue[] = []
  if (!isRecord(input)) {
    return [{ code: "not_object", path: basePath, message: "state must be an object" }]
  }
  if (input.definitionId !== definition.definitionId) {
    issues.push({
      code: "domain_invalid",
      path: `${basePath}.definitionId`,
      message: `state belongs to "${String(input.definitionId)}" but definition is "${definition.definitionId}"`,
    })
  }
  if (
    typeof input.currentState !== "string" ||
    !definition.states.some((s) => s.id === input.currentState)
  ) {
    issues.push({
      code: "invalid_state",
      path: `${basePath}.currentState`,
      message: `unknown state ${JSON.stringify(input.currentState)}`,
    })
  }
  if (typeof input.running !== "boolean") {
    issues.push({ code: "invalid_type", path: `${basePath}.running`, message: "must be boolean" })
  }
  for (const key of ["time", "elapsedInState"] as const) {
    if (!isFiniteNumber(input[key]) || (input[key] as number) < 0) {
      issues.push({
        code: "non_finite",
        path: `${basePath}.${key}`,
        message: "must be a finite number >= 0",
      })
    }
  }

  const checkBag = (bag: unknown, defs: Array<{ key: string; type: ValueType }>, name: string) => {
    if (!isRecord(bag)) {
      issues.push({
        code: "invalid_type",
        path: `${basePath}.${name}`,
        message: "must be an object",
      })
      return
    }
    const keys = new Set(defs.map((def) => def.key))
    for (const key of Object.keys(bag)) {
      if (!keys.has(key)) {
        issues.push({
          code: "unknown_reference",
          path: `${basePath}.${name}.${key}`,
          message: "unknown key",
        })
      }
    }
    for (const def of defs) {
      if (!(def.key in bag)) {
        issues.push({
          code: "missing_field",
          path: `${basePath}.${name}.${def.key}`,
          message: "missing",
        })
      } else {
        checkValueType(bag[def.key], def.type, `${basePath}.${name}.${def.key}`, issues)
      }
    }
  }
  checkBag(input.variables, definition.variables, "variables")
  checkBag(input.parameters, definition.parameters, "parameters")
  if (isRecord(input.parameters)) {
    for (const param of definition.parameters) {
      const value = input.parameters[param.key]
      if (typeof value === "number") {
        checkRange(
          param as unknown as Record<string, unknown>,
          value,
          `${basePath}.parameters.${param.key}`,
          issues,
        )
      }
    }
  }

  if (!Array.isArray(input.history)) {
    issues.push({ code: "invalid_type", path: `${basePath}.history`, message: "must be an array" })
  } else if (input.history.length > LIMITS.maxHistory) {
    issues.push({
      code: "limit_exceeded",
      path: `${basePath}.history`,
      message: `more than ${LIMITS.maxHistory} entries`,
    })
  } else {
    const stateIds = new Set(definition.states.map((state) => state.id))
    input.history.forEach((entry, index) => {
      const ok =
        isRecord(entry) &&
        isFiniteNumber(entry.t) &&
        typeof entry.from === "string" &&
        stateIds.has(entry.from) &&
        typeof entry.to === "string" &&
        stateIds.has(entry.to) &&
        typeof entry.event === "string"
      if (!ok) {
        issues.push({
          code: "invalid_state",
          path: `${basePath}.history[${index}]`,
          message: "history entries need t, from, to, event",
        })
      }
    })
  }

  const timers = input.timers
  if (!isRecord(timers) || !isRecord(timers.fired) || !isRecord(timers.accum)) {
    issues.push({
      code: "invalid_type",
      path: `${basePath}.timers`,
      message: "must be { fired, accum }",
    })
  } else {
    const timerIds = new Set((definition.timers ?? []).map((timer) => timer.id))
    for (const [id, fired] of Object.entries(timers.fired)) {
      if (!timerIds.has(id) || typeof fired !== "boolean") {
        issues.push({
          code: "invalid_state",
          path: `${basePath}.timers.fired.${id}`,
          message: "invalid",
        })
      }
    }
    for (const [id, accum] of Object.entries(timers.accum)) {
      if (!timerIds.has(id) || !isFiniteNumber(accum) || accum < 0) {
        issues.push({
          code: "invalid_state",
          path: `${basePath}.timers.accum.${id}`,
          message: "invalid",
        })
      }
    }
  }
  return issues
}
