import { validateBlueprint, type ObjectBlueprint } from "./blueprint"
import type { ObjectDescriptor } from "./descriptor"
import { generateObjectId, OBJECT_ID_PATTERN } from "./ids"
import { getObjectType, type ObjectTypeDefinition } from "./type-registry"
import type { ObjectTypeId } from "./types"
import { formatIssues, validateDescriptor, type ValidationIssue } from "./validate"

export interface CreateObjectSuccess<TState = unknown> {
  ok: true
  id: string
  objectType: ObjectTypeId
  name: string
  /** Deep copy of the input blueprint (what was requested). */
  blueprint: ObjectBlueprint
  descriptor: ObjectDescriptor
  state: TState
  /** Effective capabilities after defaults and dependency resolution. */
  capabilities: string[]
  /** Defaults applied and known limitations, for display / LLM feedback. */
  assumptions: string[]
}

export interface CreateObjectFailure {
  ok: false
  issues: ValidationIssue[]
  message: string
}

export type CreateObjectResult<TState = unknown> = CreateObjectSuccess<TState> | CreateObjectFailure

function fail(issues: ValidationIssue[]): CreateObjectFailure {
  return { ok: false, issues, message: formatIssues(issues) }
}

/**
 * Deterministic Blueprint -> Object pipeline:
 * validate blueprint -> resolve capabilities -> per-type domain build ->
 * describe (with Forma-generated id) -> self-check the descriptor.
 * `input` is intentionally `unknown` so raw LLM JSON can be passed directly.
 */
export function createObjectFromBlueprint(
  input: unknown,
  options: { id?: string } = {},
): CreateObjectResult {
  const structural = validateBlueprint(input)
  if (!structural.ok) return fail(structural.issues)

  const blueprint = structuredClone(input as ObjectBlueprint)
  const def = getObjectType(blueprint.objectType)
  if (!def) {
    return fail([
      {
        code: "unknown_type",
        path: "objectType",
        message: `no registered object type "${blueprint.objectType}"`,
      },
    ])
  }

  const id = options.id ?? generateObjectId()
  if (!OBJECT_ID_PATTERN.test(id)) {
    return fail([{ code: "invalid_id", path: "options.id", message: "invalid object id" }])
  }

  const resolved = resolveCapabilities(def, blueprint.capabilities)
  if (!resolved.ok) return fail(resolved.issues)

  const built = def.build(blueprint, resolved.capabilities)
  if (!built.ok) return fail(built.issues)

  const descriptor = def.adapter.describe(built.state, {
    id,
    name: blueprint.name.trim(),
    summary: blueprint.description?.trim() || def.description,
  })

  // Trust but verify: a factory must never emit something restore would reject.
  const check = validateDescriptor(descriptor)
  const domain = check.ok ? def.adapter.validateDomain(descriptor) : check
  if (!domain.ok) return fail(domain.issues)

  return {
    ok: true,
    id,
    objectType: def.typeId,
    name: descriptor.name,
    blueprint,
    descriptor,
    state: built.state,
    capabilities: resolved.capabilities,
    assumptions: [...resolved.assumptions, ...built.assumptions],
  }
}

function resolveCapabilities(
  def: ObjectTypeDefinition,
  requested: string[] | undefined,
):
  | { ok: true; capabilities: string[]; assumptions: string[] }
  | { ok: false; issues: ValidationIssue[] } {
  const known = new Map(def.capabilities.map((cap) => [cap.id, cap]))
  const assumptions: string[] = []

  if (requested === undefined) {
    const capabilities = def.capabilities.filter((c) => c.defaultEnabled !== false).map((c) => c.id)
    return { ok: true, capabilities, assumptions: ["capabilities not specified; using defaults"] }
  }

  const issues: ValidationIssue[] = []
  requested.forEach((id, index) => {
    if (!known.has(id)) {
      issues.push({
        code: "unknown_capability",
        path: `capabilities[${index}]`,
        message: `"${id}" is not a capability of ${def.typeId}`,
        hint: `known: ${[...known.keys()].join(", ")}`,
      })
    }
  })
  if (issues.length) return { ok: false, issues }

  const enabled = new Set(requested)
  const queue = [...requested]
  while (queue.length) {
    const cap = known.get(queue.shift() as string)
    for (const dep of cap?.dependsOn ?? []) {
      if (enabled.has(dep)) continue
      enabled.add(dep)
      queue.push(dep)
      assumptions.push(`capability "${dep}" added because "${cap?.id}" depends on it`)
    }
  }
  return { ok: true, capabilities: [...enabled], assumptions }
}
