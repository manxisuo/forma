import { COMPOSITION_LIMITS } from "@/core/composition/limits"
import type { ControlRule, EventMapRule } from "@/core/composition/types"
import { isRecord, type ValidationIssue } from "@/core/object/validate"
import type { CompositionCapabilityCatalog } from "./catalog"
import type { CompositionPlan, PlannedConnection, PlannedObject, PlannedPort } from "./types"

export type PlanValidationResult =
  | { ok: true; value: CompositionPlan }
  | { ok: false; issues: ValidationIssue[] }

function issue(
  code: ValidationIssue["code"],
  path: string,
  message: string,
  hint?: string,
): ValidationIssue {
  return hint ? { code, path, message, hint } : { code, path, message }
}

const DIRECTIONS = new Set(["input", "output"])
const DATA_TYPES = new Set(["number", "string", "boolean", "event"])
const CONN_TYPES = new Set(["data", "event", "control"])
const SOURCES = new Set(["reuse", "generate"])
const BIND_KINDS = new Set([
  "currentState",
  "running",
  "parameter",
  "computed",
  "variable",
  "force-state",
  "state-changed",
  "accept-event",
])

function validatePort(port: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(port)) {
    issues.push(issue("invalid_type", path, "port must be an object"))
    return
  }
  if (typeof port.id !== "string" || !port.id) {
    issues.push(issue("missing_field", `${path}.id`, "required non-empty string"))
  }
  if (typeof port.name !== "string" || !port.name) {
    issues.push(issue("missing_field", `${path}.name`, "required non-empty string"))
  }
  if (typeof port.direction !== "string" || !DIRECTIONS.has(port.direction)) {
    issues.push(issue("domain_invalid", `${path}.direction`, "must be input | output"))
  }
  if (typeof port.dataType !== "string" || !DATA_TYPES.has(port.dataType)) {
    issues.push(issue("domain_invalid", `${path}.dataType`, "invalid dataType"))
  }
  if (!isRecord(port.bind) || typeof port.bind.kind !== "string" || !BIND_KINDS.has(port.bind.kind)) {
    issues.push(issue("domain_invalid", `${path}.bind`, "bind.kind required"))
  } else {
    const kind = port.bind.kind
    if (
      (kind === "parameter" || kind === "computed" || kind === "variable") &&
      (typeof port.bind.key !== "string" || !port.bind.key)
    ) {
      issues.push(issue("missing_field", `${path}.bind.key`, "key required"))
    }
    if (kind === "accept-event" && (typeof port.bind.event !== "string" || !port.bind.event)) {
      issues.push(issue("missing_field", `${path}.bind.event`, "event required"))
    }
  }
}

function validateObject(
  object: unknown,
  path: string,
  catalog: CompositionCapabilityCatalog,
  issues: ValidationIssue[],
): void {
  if (!isRecord(object)) {
    issues.push(issue("invalid_type", path, "object must be an object"))
    return
  }
  if (typeof object.plannedId !== "string" || !object.plannedId) {
    issues.push(issue("missing_field", `${path}.plannedId`, "required"))
  }
  if (typeof object.name !== "string" || !object.name) {
    issues.push(issue("missing_field", `${path}.name`, "required"))
  }
  if (typeof object.description !== "string") {
    issues.push(issue("invalid_type", `${path}.description`, "must be string"))
  }
  if (typeof object.objectType !== "string" || !object.objectType) {
    issues.push(issue("missing_field", `${path}.objectType`, "required"))
  }
  if (typeof object.source !== "string" || !SOURCES.has(object.source)) {
    issues.push(issue("domain_invalid", `${path}.source`, "must be reuse | generate"))
  }
  if (object.source === "reuse") {
    if (typeof object.reuseRef !== "string" || !object.reuseRef) {
      issues.push(issue("missing_field", `${path}.reuseRef`, "required when source=reuse"))
    } else if (!catalog.templates.some((t) => t.id === object.reuseRef)) {
      issues.push(
        issue(
          "unknown_reference",
          `${path}.reuseRef`,
          `template "${object.reuseRef}" not in capability catalog`,
        ),
      )
    }
  }
  if (object.source === "generate") {
    const spec = object.generationSpec
    if (!isRecord(spec) || (typeof spec.request !== "string" && !isRecord(spec.definition))) {
      issues.push(
        issue(
          "missing_field",
          `${path}.generationSpec`,
          "generate requires generationSpec.request and/or generationSpec.definition",
        ),
      )
    }
  }
  if (!Array.isArray(object.ports)) {
    issues.push(issue("invalid_type", `${path}.ports`, "must be an array"))
  } else {
    if (object.ports.length > COMPOSITION_LIMITS.maxPortsPerChild) {
      issues.push(
        issue(
          "limit_exceeded",
          `${path}.ports`,
          `at most ${COMPOSITION_LIMITS.maxPortsPerChild} ports`,
        ),
      )
    }
    const portIds = new Set<string>()
    object.ports.forEach((port, index) => {
      validatePort(port, `${path}.ports[${index}]`, issues)
      if (isRecord(port) && typeof port.id === "string") {
        if (portIds.has(port.id)) {
          issues.push(issue("duplicate_key", `${path}.ports[${index}].id`, `duplicate port id`))
        }
        portIds.add(port.id)
      }
    })
  }
  if (object.requiredCapabilities !== undefined && !Array.isArray(object.requiredCapabilities)) {
    issues.push(issue("invalid_type", `${path}.requiredCapabilities`, "must be string[]"))
  }
  if (object.parameterOverrides !== undefined) {
    if (!isRecord(object.parameterOverrides)) {
      issues.push(issue("invalid_type", `${path}.parameterOverrides`, "must be an object"))
    } else {
      for (const [key, value] of Object.entries(object.parameterOverrides)) {
        if (
          typeof value !== "string" &&
          typeof value !== "number" &&
          typeof value !== "boolean"
        ) {
          issues.push(
            issue(
              "invalid_type",
              `${path}.parameterOverrides.${key}`,
              "override values must be string | number | boolean",
            ),
          )
        }
      }
    }
  }
}

function validateConnection(
  connection: unknown,
  path: string,
  objectIds: Set<string>,
  issues: ValidationIssue[],
): void {
  if (!isRecord(connection)) {
    issues.push(issue("invalid_type", path, "connection must be an object"))
    return
  }
  if (typeof connection.plannedId !== "string" || !connection.plannedId) {
    issues.push(issue("missing_field", `${path}.plannedId`, "required"))
  }
  if (typeof connection.type !== "string" || !CONN_TYPES.has(connection.type)) {
    issues.push(issue("domain_invalid", `${path}.type`, "must be data | event | control"))
  }
  for (const key of ["sourceObjectId", "sourcePort", "targetObjectId", "targetPort"] as const) {
    if (typeof connection[key] !== "string" || !connection[key]) {
      issues.push(issue("missing_field", `${path}.${key}`, "required"))
    }
  }
  if (
    typeof connection.sourceObjectId === "string" &&
    !objectIds.has(connection.sourceObjectId)
  ) {
    issues.push(
      issue("unknown_reference", `${path}.sourceObjectId`, "unknown planned object"),
    )
  }
  if (
    typeof connection.targetObjectId === "string" &&
    !objectIds.has(connection.targetObjectId)
  ) {
    issues.push(
      issue("unknown_reference", `${path}.targetObjectId`, "unknown planned object"),
    )
  }
  if (connection.type === "control") {
    if (!Array.isArray(connection.rules)) {
      issues.push(issue("missing_field", `${path}.rules`, "control connections require rules[]"))
    } else if (connection.rules.length === 0) {
      issues.push(issue("domain_invalid", `${path}.rules`, "control needs at least one rule"))
    } else {
      connection.rules.forEach((rule, index) => {
        validatePlannedControlRule(rule, `${path}.rules[${index}]`, issues)
      })
    }
  } else if (connection.rules !== undefined) {
    issues.push(
      issue("domain_invalid", `${path}.rules`, `${String(connection.type)} connection must not declare rules`),
    )
  }
}

function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
}

/** Strict shape check used during plan validation (before composition validate). */
function validatePlannedControlRule(
  rule: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  const normalized = normalizeControlRule(rule)
  if (!normalized) {
    issues.push(
      issue(
        "invalid_type",
        path,
        'rule must be { when: { equals: string|number|boolean }, then: { kind: "force-state"|"set-running"|"release", ... } }',
        'Example: { "when": { "equals": "on" }, "then": { "kind": "force-state", "state": "on" } }',
      ),
    )
    return
  }
  if (normalized.then.kind === "force-state" && !normalized.then.state) {
    issues.push(issue("missing_field", `${path}.then.state`, "required for force-state"))
  }
  if (normalized.then.kind === "set-running" && typeof normalized.then.running !== "boolean") {
    issues.push(issue("invalid_type", `${path}.then.running`, "must be boolean"))
  }
}

/**
 * Tolerate common LLM rule variants so DeepSeek-style output can be repaired locally
 * before composition validation. Returns null when the rule cannot be understood.
 */
export function normalizeControlRule(rule: unknown): ControlRule | null {
  if (!isRecord(rule)) return null

  let equals: unknown
  if (isRecord(rule.when)) {
    equals = rule.when.equals ?? rule.when.eq ?? rule.when.value
  } else if (isScalar(rule.when)) {
    equals = rule.when
  }
  if (!isScalar(equals)) return null

  const rawThen = isRecord(rule.then)
    ? rule.then
    : isRecord(rule.action)
      ? rule.action
      : isScalar(rule.then)
        ? { kind: "force-state", state: rule.then }
        : null
  if (!rawThen) return null

  if (rawThen.kind === "force-state" || rawThen.kind === "set-running" || rawThen.kind === "release") {
    if (rawThen.kind === "force-state") {
      const state = typeof rawThen.state === "string" ? rawThen.state : undefined
      if (!state) return null
      return { when: { equals }, then: { kind: "force-state", state } }
    }
    if (rawThen.kind === "set-running") {
      if (typeof rawThen.running !== "boolean") return null
      return { when: { equals }, then: { kind: "set-running", running: rawThen.running } }
    }
    return { when: { equals }, then: { kind: "release" } }
  }

  // { "force-state": "on" } or { "set-running": true }
  if (typeof rawThen["force-state"] === "string") {
    return { when: { equals }, then: { kind: "force-state", state: rawThen["force-state"] } }
  }
  if (typeof rawThen["set-running"] === "boolean") {
    return { when: { equals }, then: { kind: "set-running", running: rawThen["set-running"] } }
  }
  if (rawThen.release === true || rawThen.kind === "release") {
    return { when: { equals }, then: { kind: "release" } }
  }

  return null
}

export function normalizeEventMapRule(rule: unknown): EventMapRule | null {
  if (!isRecord(rule)) return null
  const equals = isRecord(rule.when)
    ? (rule.when.equals ?? rule.when.eq ?? rule.when.value)
    : isScalar(rule.when)
      ? rule.when
      : undefined
  const dispatch =
    typeof rule.dispatch === "string"
      ? rule.dispatch
      : typeof rule.event === "string"
        ? rule.event
        : undefined
  if (!isScalar(equals) || !dispatch) return null
  return { when: { equals }, dispatch }
}

/** Normalize connection rules/eventMap in-place on a validated plan clone. */
export function normalizePlanConnections(plan: CompositionPlan): CompositionPlan {
  const connections = plan.connections.map((connection) => {
    if (connection.type === "control" && Array.isArray(connection.rules)) {
      const rules = connection.rules
        .map((rule) => normalizeControlRule(rule))
        .filter((rule): rule is ControlRule => rule !== null)
      return { ...connection, rules }
    }
    if (connection.type === "event" && Array.isArray(connection.eventMap)) {
      const eventMap = connection.eventMap
        .map((rule) => normalizeEventMapRule(rule))
        .filter((rule): rule is EventMapRule => rule !== null)
      return { ...connection, eventMap: eventMap.length ? eventMap : undefined }
    }
    return connection
  })
  return { ...plan, connections }
}

function readStringArray(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
): string[] {
  const value = source[key]
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    issues.push(issue("invalid_type", key, "must be an array of strings"))
    return []
  }
  return value as string[]
}

/** Structural validation of a CompositionPlan against the capability catalog. */
export function validateCompositionPlan(
  plan: unknown,
  catalog: CompositionCapabilityCatalog,
): PlanValidationResult {
  const issues: ValidationIssue[] = []
  if (!isRecord(plan)) {
    return { ok: false, issues: [issue("not_object", "", "plan must be an object")] }
  }
  if (typeof plan.planId !== "string" || !plan.planId) {
    issues.push(issue("missing_field", "planId", "required"))
  }
  if (typeof plan.name !== "string" || !plan.name.trim()) {
    issues.push(issue("missing_field", "name", "required"))
  }
  if (typeof plan.description !== "string") {
    issues.push(issue("invalid_type", "description", "must be string"))
  }
  if (!Array.isArray(plan.objects) || plan.objects.length === 0) {
    issues.push(issue("missing_field", "objects", "at least one planned object required"))
  } else if (plan.objects.length > COMPOSITION_LIMITS.maxChildren) {
    issues.push(
      issue(
        "limit_exceeded",
        "objects",
        `at most ${COMPOSITION_LIMITS.maxChildren} objects`,
      ),
    )
  }

  const objectIds = new Set<string>()
  if (Array.isArray(plan.objects)) {
    plan.objects.forEach((object, index) => {
      validateObject(object, `objects[${index}]`, catalog, issues)
      if (isRecord(object) && typeof object.plannedId === "string" && object.plannedId) {
        if (objectIds.has(object.plannedId)) {
          issues.push(issue("duplicate_key", `objects[${index}].plannedId`, "duplicate plannedId"))
        }
        objectIds.add(object.plannedId)
      }
    })
  }

  if (!Array.isArray(plan.connections)) {
    issues.push(issue("invalid_type", "connections", "must be an array"))
  } else if (plan.connections.length > COMPOSITION_LIMITS.maxConnections) {
    issues.push(
      issue(
        "limit_exceeded",
        "connections",
        `at most ${COMPOSITION_LIMITS.maxConnections} connections`,
      ),
    )
  } else {
    const connIds = new Set<string>()
    plan.connections.forEach((connection, index) => {
      validateConnection(connection, `connections[${index}]`, objectIds, issues)
      if (isRecord(connection) && typeof connection.plannedId === "string") {
        if (connIds.has(connection.plannedId)) {
          issues.push(
            issue("duplicate_key", `connections[${index}].plannedId`, "duplicate plannedId"),
          )
        }
        connIds.add(connection.plannedId)
      }
    })
  }

  const assumptions = readStringArray(plan, "assumptions", issues)
  const warnings = readStringArray(plan, "warnings", issues)
  const unsupported = readStringArray(plan, "unsupported", issues)

  if (issues.length > 0) return { ok: false, issues }

  const normalized = normalizePlanConnections({
    planId: plan.planId as string,
    name: plan.name as string,
    description: (plan.description as string) ?? "",
    objects: plan.objects as PlannedObject[],
    connections: plan.connections as PlannedConnection[],
    assumptions,
    warnings,
    unsupported,
  })

  // After normalization, control rules must still be present and well-formed.
  normalized.connections.forEach((connection, index) => {
    if (connection.type !== "control") return
    if (!connection.rules?.length) {
      issues.push(
        issue(
          "domain_invalid",
          `connections[${index}].rules`,
          "control rules could not be normalized to {when.equals, then.kind}",
          'Example: { "when": { "equals": "on" }, "then": { "kind": "force-state", "state": "on" } }',
        ),
      )
    }
  })
  if (issues.length > 0) return { ok: false, issues }

  return { ok: true, value: normalized }
}

export function formatPlanIssues(issues: ValidationIssue[]): string {
  return issues.map((i) => `${i.path || "(root)"}: [${i.code}] ${i.message}`).join("\n")
}

/** Ensure planned connection ports exist on the planned objects (semantic check). */
export function validatePlanPortRefs(plan: CompositionPlan): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const portsByObject = new Map<string, Set<string>>()
  for (const object of plan.objects) {
    portsByObject.set(object.plannedId, new Set(object.ports.map((p: PlannedPort) => p.id)))
  }
  plan.connections.forEach((connection, index) => {
    const sourcePorts = portsByObject.get(connection.sourceObjectId)
    const targetPorts = portsByObject.get(connection.targetObjectId)
    if (sourcePorts && !sourcePorts.has(connection.sourcePort)) {
      issues.push(
        issue(
          "unknown_reference",
          `connections[${index}].sourcePort`,
          `port "${connection.sourcePort}" not on object "${connection.sourceObjectId}"`,
        ),
      )
    }
    if (targetPorts && !targetPorts.has(connection.targetPort)) {
      issues.push(
        issue(
          "unknown_reference",
          `connections[${index}].targetPort`,
          `port "${connection.targetPort}" not on object "${connection.targetObjectId}"`,
        ),
      )
    }
  })
  return issues
}
