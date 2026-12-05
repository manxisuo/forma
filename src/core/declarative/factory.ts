import type { ObjectDescriptor } from "@/core/object/descriptor"
import { generateObjectId, OBJECT_ID_PATTERN } from "@/core/object/ids"
import { formatIssues, validateDescriptor, type ValidationIssue } from "@/core/object/validate"
import { declarativeAdapter } from "./adapter"
import { tryCreateRuntime } from "./runtime"
import type { DeclarativeObjectDefinition, DeclarativeState, Value } from "./types"

export interface CreateDeclarativeSuccess {
  ok: true
  id: string
  objectType: "declarative"
  name: string
  definition: DeclarativeObjectDefinition
  descriptor: ObjectDescriptor
  state: DeclarativeState
  assumptions: string[]
}

export interface CreateDeclarativeFailure {
  ok: false
  issues: ValidationIssue[]
  message: string
}

export type CreateDeclarativeResult = CreateDeclarativeSuccess | CreateDeclarativeFailure

function fail(issues: ValidationIssue[]): CreateDeclarativeFailure {
  return { ok: false, issues, message: formatIssues(issues) }
}

/**
 * Definition -> object pipeline (counterpart of createObjectFromBlueprint):
 * validate the definition, build the initial state, describe with a Forma-minted id and
 * self-check the descriptor through the adapter so restore can never reject it.
 */
export function createObjectFromDefinition(
  input: unknown,
  options: { id?: string; name?: string; parameterOverrides?: Record<string, Value> } = {},
): CreateDeclarativeResult {
  const id = options.id ?? generateObjectId()
  if (!OBJECT_ID_PATTERN.test(id)) {
    return fail([{ code: "invalid_id", path: "options.id", message: "invalid object id" }])
  }
  const created = tryCreateRuntime(input, {
    id,
    name: options.name,
    parameterOverrides: options.parameterOverrides,
  })
  if (!created.ok) return fail(created.issues)

  const { runtime } = created
  const descriptor = runtime.toDescriptor()
  const check = validateDescriptor(descriptor)
  const domain = check.ok ? declarativeAdapter.validateDomain(descriptor) : check
  if (!domain.ok) return fail(domain.issues)

  return {
    ok: true,
    id,
    objectType: "declarative",
    name: runtime.name,
    definition: runtime.definition,
    descriptor,
    state: runtime.getSnapshot(),
    assumptions: [
      `interpreted from definition "${runtime.definition.definitionId}" by the shared declarative runtime`,
    ],
  }
}
