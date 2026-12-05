import { prepareDefinition } from "@/core/declarative/validate"
import {
  formatIssues,
  isRecord,
  type ValidationIssue,
  type ValidationResult,
} from "@/core/object/validate"
import { COMPOSITION_LIMITS } from "./limits"
import {
  COMPOSITION_SCHEMA_VERSION,
  inferPortKind,
  type CompositeChild,
  type CompositeObjectDefinition,
  type ControlRule,
  type ObjectPort,
  type PortBind,
} from "./types"

function isControlCompatibleSource(port: ObjectPort): boolean {
  const kind = inferPortKind(port)
  if (kind === "control") return true
  // Control triggers may read ordinary data outputs (state / params / computed).
  return (
    port.bind.kind === "currentState" ||
    port.bind.kind === "running" ||
    port.bind.kind === "parameter" ||
    port.bind.kind === "computed" ||
    port.bind.kind === "variable"
  )
}

const PORT_DIRECTIONS = new Set(["input", "output"])
const PORT_DATA_TYPES = new Set(["number", "string", "boolean", "event"])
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
const CONNECTION_TYPES = new Set(["data", "event", "control"])

function issue(
  code: ValidationIssue["code"],
  path: string,
  message: string,
  hint?: string,
): ValidationIssue {
  return hint ? { code, path, message, hint } : { code, path, message }
}

function validateBind(bind: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(bind) || typeof bind.kind !== "string") {
    issues.push(issue("invalid_type", path, "bind must be an object with kind"))
    return
  }
  if (!BIND_KINDS.has(bind.kind)) {
    issues.push(issue("domain_invalid", `${path}.kind`, `unknown bind kind "${bind.kind}"`))
    return
  }
  if (
    (bind.kind === "parameter" || bind.kind === "computed" || bind.kind === "variable") &&
    (typeof bind.key !== "string" || !bind.key)
  ) {
    issues.push(issue("missing_field", `${path}.key`, "key required for this bind kind"))
  }
  if (bind.kind === "accept-event" && (typeof bind.event !== "string" || !bind.event)) {
    issues.push(issue("missing_field", `${path}.event`, "event id required for accept-event"))
  }
}

function validatePort(port: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(port)) {
    issues.push(issue("invalid_type", path, "port must be an object"))
    return
  }
  if (typeof port.id !== "string" || !port.id) {
    issues.push(issue("missing_field", `${path}.id`, "required string"))
  }
  if (typeof port.name !== "string" || !port.name) {
    issues.push(issue("missing_field", `${path}.name`, "required string"))
  }
  if (!PORT_DIRECTIONS.has(port.direction as string)) {
    issues.push(issue("domain_invalid", `${path}.direction`, "must be input or output"))
  }
  if (!PORT_DATA_TYPES.has(port.dataType as string)) {
    issues.push(issue("domain_invalid", `${path}.dataType`, "unsupported data type"))
  }
  validateBind(port.bind, `${path}.bind`, issues)

  const bind = port.bind as PortBind | undefined
  if (bind?.kind === "force-state" && port.direction !== "input") {
    issues.push(issue("domain_invalid", path, "force-state bind requires input direction"))
  }
  if (bind?.kind === "force-state" && port.dataType !== "string") {
    issues.push(issue("domain_invalid", `${path}.dataType`, "force-state input must be string"))
  }
  if (bind?.kind === "accept-event" && port.direction !== "input") {
    issues.push(issue("domain_invalid", path, "accept-event bind requires input direction"))
  }
  if (bind?.kind === "state-changed" && port.direction !== "output") {
    issues.push(issue("domain_invalid", path, "state-changed bind requires output direction"))
  }
  if (
    (bind?.kind === "currentState" || bind?.kind === "state-changed") &&
    port.dataType !== "string" &&
    port.dataType !== "event"
  ) {
    issues.push(issue("domain_invalid", `${path}.dataType`, "state ports must be string or event"))
  }
  if (bind?.kind === "running" && port.dataType !== "boolean") {
    issues.push(issue("domain_invalid", `${path}.dataType`, "running port must be boolean"))
  }
}

function validateRule(
  rule: unknown,
  path: string,
  targetStates: Set<string>,
  issues: ValidationIssue[],
): void {
  if (!isRecord(rule) || !isRecord(rule.when) || !isRecord(rule.then)) {
    issues.push(issue("invalid_type", path, "rule needs when and then objects"))
    return
  }
  const eq = rule.when.equals
  if (typeof eq !== "string" && typeof eq !== "number" && typeof eq !== "boolean") {
    issues.push(issue("invalid_type", `${path}.when.equals`, "must be string|number|boolean"))
  }
  const then = rule.then
  if (then.kind === "force-state") {
    if (typeof then.state !== "string" || !then.state) {
      issues.push(issue("missing_field", `${path}.then.state`, "required string"))
    } else if (!targetStates.has(then.state)) {
      issues.push(
        issue(
          "domain_invalid",
          `${path}.then.state`,
          `state "${then.state}" not declared on target child`,
        ),
      )
    }
  } else if (then.kind === "set-running") {
    if (typeof then.running !== "boolean") {
      issues.push(issue("invalid_type", `${path}.then.running`, "must be boolean"))
    }
  } else if (then.kind === "release") {
    // no extra fields
  } else {
    issues.push(
      issue("domain_invalid", `${path}.then.kind`, `unknown action "${String(then.kind)}"`),
    )
  }
}

function validateChild(child: unknown, path: string, issues: ValidationIssue[]): void {
  if (!isRecord(child)) {
    issues.push(issue("invalid_type", path, "child must be an object"))
    return
  }
  if (typeof child.childId !== "string" || !child.childId) {
    issues.push(issue("missing_field", `${path}.childId`, "required string"))
  }
  if (typeof child.label !== "string" || !child.label) {
    issues.push(issue("missing_field", `${path}.label`, "required string"))
  }
  const prepared = prepareDefinition(child.definition)
  if (!prepared.ok) {
    for (const item of prepared.issues) {
      issues.push({
        ...item,
        path: `${path}.definition.${item.path}`.replace(/\.$/, ""),
      })
    }
  }

  if (!Array.isArray(child.ports)) {
    issues.push(issue("invalid_type", `${path}.ports`, "must be an array"))
    return
  }
  if (child.ports.length > COMPOSITION_LIMITS.maxPortsPerChild) {
    issues.push(
      issue(
        "domain_invalid",
        `${path}.ports`,
        `at most ${COMPOSITION_LIMITS.maxPortsPerChild} ports per child`,
      ),
    )
  }
  const seen = new Set<string>()
  child.ports.forEach((port, index) => {
    validatePort(port, `${path}.ports[${index}]`, issues)
    if (isRecord(port) && typeof port.id === "string" && port.id) {
      if (seen.has(port.id)) {
        issues.push(
          issue("duplicate_key", `${path}.ports[${index}].id`, `duplicate port "${port.id}"`),
        )
      }
      seen.add(port.id)
    }
  })

  // Bind keys must exist on the child definition when preparation succeeded.
  if (prepared.ok) {
    const def = prepared.definition
    const paramKeys = new Set(def.parameters.map((p) => p.key))
    const varKeys = new Set(def.variables.map((v) => v.key))
    const computedKeys = new Set(def.computed.map((c) => c.key))
    child.ports.forEach((port, index) => {
      if (!isRecord(port) || !isRecord(port.bind)) return
      const bind = port.bind as PortBind
      if (bind.kind === "parameter" && !paramKeys.has(bind.key)) {
        issues.push(
          issue(
            "domain_invalid",
            `${path}.ports[${index}].bind.key`,
            `unknown parameter "${bind.key}"`,
          ),
        )
      }
      if (bind.kind === "variable" && !varKeys.has(bind.key)) {
        issues.push(
          issue(
            "domain_invalid",
            `${path}.ports[${index}].bind.key`,
            `unknown variable "${bind.key}"`,
          ),
        )
      }
      if (bind.kind === "computed" && !computedKeys.has(bind.key)) {
        issues.push(
          issue(
            "domain_invalid",
            `${path}.ports[${index}].bind.key`,
            `unknown computed "${bind.key}"`,
          ),
        )
      }
    })
  }
}

/**
 * Validate an untrusted CompositeObjectDefinition. Returns a deep-cloned definition on success.
 */
export function validateComposition(input: unknown): ValidationResult & {
  definition?: CompositeObjectDefinition
} {
  const issues: ValidationIssue[] = []
  if (!isRecord(input)) {
    return {
      ok: false,
      issues: [issue("not_object", "", "composition must be an object")],
    }
  }
  if (input.schemaVersion !== COMPOSITION_SCHEMA_VERSION) {
    issues.push(
      issue(
        "unsupported_schema",
        "schemaVersion",
        `expected ${COMPOSITION_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
      ),
    )
  }
  if (typeof input.compositionId !== "string" || !input.compositionId) {
    issues.push(issue("missing_field", "compositionId", "required string"))
  }
  if (
    !isRecord(input.metadata) ||
    typeof input.metadata.name !== "string" ||
    !input.metadata.name
  ) {
    issues.push(issue("missing_field", "metadata.name", "required string"))
  }
  if (!Array.isArray(input.children)) {
    issues.push(issue("invalid_type", "children", "must be an array"))
  } else {
    if (input.children.length < 1) {
      issues.push(issue("domain_invalid", "children", "at least one child required"))
    }
    if (input.children.length > COMPOSITION_LIMITS.maxChildren) {
      issues.push(
        issue("domain_invalid", "children", `at most ${COMPOSITION_LIMITS.maxChildren} children`),
      )
    }
    const childIds = new Set<string>()
    input.children.forEach((child, index) => {
      validateChild(child, `children[${index}]`, issues)
      if (isRecord(child) && typeof child.childId === "string" && child.childId) {
        if (childIds.has(child.childId)) {
          issues.push(
            issue(
              "duplicate_key",
              `children[${index}].childId`,
              `duplicate childId "${child.childId}"`,
            ),
          )
        }
        childIds.add(child.childId)
      }
    })
  }

  if (!Array.isArray(input.connections)) {
    issues.push(issue("invalid_type", "connections", "must be an array"))
  } else {
    if (input.connections.length > COMPOSITION_LIMITS.maxConnections) {
      issues.push(
        issue(
          "domain_invalid",
          "connections",
          `at most ${COMPOSITION_LIMITS.maxConnections} connections`,
        ),
      )
    }
    const children = (Array.isArray(input.children) ? input.children : []) as CompositeChild[]
    const byId = new Map(children.filter((c) => c && c.childId).map((c) => [c.childId, c]))
    const connIds = new Set<string>()

    input.connections.forEach((raw, index) => {
      const path = `connections[${index}]`
      if (!isRecord(raw)) {
        issues.push(issue("invalid_type", path, "connection must be an object"))
        return
      }
      if (typeof raw.id !== "string" || !raw.id) {
        issues.push(issue("missing_field", `${path}.id`, "required string"))
      } else if (connIds.has(raw.id)) {
        issues.push(issue("duplicate_key", `${path}.id`, `duplicate connection "${raw.id}"`))
      } else {
        connIds.add(raw.id)
      }
      if (!CONNECTION_TYPES.has(raw.type as string)) {
        issues.push(issue("domain_invalid", `${path}.type`, 'must be "data" | "event" | "control"'))
      }
      const connType = raw.type as string
      if (
        !isRecord(raw.from) ||
        typeof raw.from.childId !== "string" ||
        typeof raw.from.portId !== "string"
      ) {
        issues.push(issue("invalid_type", `${path}.from`, "need childId and portId"))
        return
      }
      if (
        !isRecord(raw.to) ||
        typeof raw.to.childId !== "string" ||
        typeof raw.to.portId !== "string"
      ) {
        issues.push(issue("invalid_type", `${path}.to`, "need childId and portId"))
        return
      }
      const fromRef = raw.from as { childId: string; portId: string }
      const toRef = raw.to as { childId: string; portId: string }
      if (fromRef.childId === toRef.childId) {
        issues.push(issue("domain_invalid", path, "self-connection is not allowed in v1"))
      }
      const fromChild = byId.get(fromRef.childId)
      const toChild = byId.get(toRef.childId)
      if (!fromChild) {
        issues.push(
          issue("domain_invalid", `${path}.from.childId`, `unknown child "${fromRef.childId}"`),
        )
      }
      if (!toChild) {
        issues.push(
          issue("domain_invalid", `${path}.to.childId`, `unknown child "${toRef.childId}"`),
        )
      }
      const fromPort = fromChild?.ports.find((p) => p.id === fromRef.portId)
      const toPort = toChild?.ports.find((p) => p.id === toRef.portId)
      if (fromChild && !fromPort) {
        issues.push(
          issue("domain_invalid", `${path}.from.portId`, `unknown port "${fromRef.portId}"`),
        )
      }
      if (toChild && !toPort) {
        issues.push(issue("domain_invalid", `${path}.to.portId`, `unknown port "${toRef.portId}"`))
      }
      if (fromPort && fromPort.direction !== "output") {
        issues.push(issue("domain_invalid", `${path}.from`, "source port must be an output"))
      }
      if (toPort && toPort.direction !== "input") {
        issues.push(issue("domain_invalid", `${path}.to`, "target port must be an input"))
      }

      if (connType === "control") {
        if (fromPort && !isControlCompatibleSource(fromPort)) {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.from`,
              "control source must be a control-compatible output",
              "use currentState/running/parameter/computed/variable or a control port",
            ),
          )
        }
        if (fromPort && inferPortKind(fromPort) === "event") {
          issues.push(
            issue("domain_invalid", `${path}.from`, "event ports cannot drive control connections"),
          )
        }
        if (toPort && inferPortKind(toPort) !== "control") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.to`,
              "control target must be a control input",
              "bind force-state or running",
            ),
          )
        }
        if (toPort && toPort.bind.kind !== "force-state" && toPort.bind.kind !== "running") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.to`,
              "control target must bind force-state or running",
            ),
          )
        }
        if (!Array.isArray(raw.rules)) {
          issues.push(issue("invalid_type", `${path}.rules`, "must be an array"))
        } else {
          if (raw.rules.length > COMPOSITION_LIMITS.maxRulesPerConnection) {
            issues.push(
              issue(
                "domain_invalid",
                `${path}.rules`,
                `at most ${COMPOSITION_LIMITS.maxRulesPerConnection} rules`,
              ),
            )
          }
          if (raw.rules.length === 0) {
            issues.push(issue("domain_invalid", `${path}.rules`, "control needs at least one rule"))
          }
          const targetStates = new Set((toChild?.definition.states ?? []).map((s) => s.id))
          raw.rules.forEach((rule, ruleIndex) => {
            validateRule(rule as ControlRule, `${path}.rules[${ruleIndex}]`, targetStates, issues)
          })
        }
      } else if (raw.rules !== undefined) {
        issues.push(
          issue("domain_invalid", `${path}.rules`, `${connType} connection must not declare rules`),
        )
      }

      if (connType !== "event" && raw.eventMap !== undefined) {
        issues.push(
          issue(
            "domain_invalid",
            `${path}.eventMap`,
            "eventMap is only valid on event connections",
          ),
        )
      }
      if (connType === "event" && raw.eventMap !== undefined) {
        if (!Array.isArray(raw.eventMap)) {
          issues.push(issue("invalid_type", `${path}.eventMap`, "must be an array"))
        } else {
          raw.eventMap.forEach((rule, ruleIndex) => {
            if (
              !isRecord(rule) ||
              !isRecord(rule.when) ||
              (typeof rule.when.equals !== "string" &&
                typeof rule.when.equals !== "number" &&
                typeof rule.when.equals !== "boolean") ||
              typeof rule.dispatch !== "string" ||
              !rule.dispatch
            ) {
              issues.push(
                issue(
                  "invalid_type",
                  `${path}.eventMap[${ruleIndex}]`,
                  "need {when.equals, dispatch}",
                ),
              )
            }
          })
        }
      }

      if (connType === "data") {
        if (fromPort && inferPortKind(fromPort) !== "data") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.from`,
              `data connection requires data output (got ${inferPortKind(fromPort)})`,
            ),
          )
        }
        if (toPort && inferPortKind(toPort) !== "data") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.to`,
              `data connection requires data input (got ${inferPortKind(toPort)})`,
            ),
          )
        }
        if (fromPort && fromPort.dataType === "event") {
          issues.push(
            issue("domain_invalid", `${path}.from`, "data source cannot use event dataType"),
          )
        }
        if (toPort && toPort.dataType === "event") {
          issues.push(
            issue("domain_invalid", `${path}.to`, "data target cannot use event dataType"),
          )
        }
        if (fromPort && toPort && fromPort.dataType !== toPort.dataType) {
          issues.push(
            issue(
              "domain_invalid",
              path,
              `dataType mismatch ${fromPort.dataType} → ${toPort.dataType}`,
            ),
          )
        }
        if (toPort && toPort.bind.kind !== "variable" && toPort.bind.kind !== "parameter") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.to`,
              "data target must bind variable or writable parameter",
            ),
          )
        }
      }

      if (connType === "event") {
        if (fromPort && inferPortKind(fromPort) !== "event") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.from`,
              `event connection requires event output (got ${inferPortKind(fromPort)})`,
            ),
          )
        }
        if (toPort && inferPortKind(toPort) !== "event") {
          issues.push(
            issue(
              "domain_invalid",
              `${path}.to`,
              `event connection requires event input (got ${inferPortKind(toPort)})`,
            ),
          )
        }
        if (toPort && toPort.bind.kind !== "accept-event") {
          issues.push(issue("domain_invalid", `${path}.to`, "event target must bind accept-event"))
        }
        if (fromPort && fromPort.bind.kind !== "state-changed") {
          issues.push(
            issue("domain_invalid", `${path}.from`, "event source must bind state-changed"),
          )
        }
      }
    })
  }

  if (issues.length) return { ok: false, issues }

  const definition = structuredClone(input) as unknown as CompositeObjectDefinition
  return { ok: true, issues: [], definition }
}

export function formatCompositionIssues(issues: ValidationIssue[]): string {
  return formatIssues(issues)
}
