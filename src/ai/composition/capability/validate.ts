import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { bindExistsOnDefinition } from "./ports"
import type { ObjectCapability } from "./types"

export interface CatalogValidationIssue {
  code:
    | "missing_definition"
    | "duplicate_id"
    | "stale_port"
    | "port_bind_mismatch"
    | "parameter_mismatch"
    | "id_mismatch"
  definitionId: string
  message: string
  path?: string
}

export interface CatalogValidationReport {
  ok: boolean
  issues: CatalogValidationIssue[]
  entryCount: number
  invalidCount: number
}

export interface CatalogValidatable {
  listEntries(): Array<{ capability: ObjectCapability; definition: DeclarativeObjectDefinition }>
  getDefinition(definitionId: string): DeclarativeObjectDefinition | undefined
}

export function validateCapabilityCatalog(catalog: CatalogValidatable): CatalogValidationReport {
  const issues: CatalogValidationIssue[] = []
  const seen = new Set<string>()
  const entries = catalog.listEntries()

  for (const entry of entries) {
    const { capability, definition } = entry
    const id = capability.definitionId

    if (seen.has(id)) {
      issues.push({
        code: "duplicate_id",
        definitionId: id,
        message: `duplicate catalog entry for ${id}`,
      })
    }
    seen.add(id)

    if (capability.definitionId !== definition.definitionId) {
      issues.push({
        code: "id_mismatch",
        definitionId: id,
        message: `capability.definitionId (${capability.definitionId}) != definition.definitionId (${definition.definitionId})`,
      })
    }

    if (capability.id !== `cap:${definition.definitionId}`) {
      issues.push({
        code: "id_mismatch",
        definitionId: id,
        path: "capability.id",
        message: `capability.id should be cap:${definition.definitionId}`,
      })
    }

    for (const port of capability.ports) {
      if (!bindExistsOnDefinition(definition, port.bind)) {
        issues.push({
          code: "stale_port",
          definitionId: id,
          path: `ports.${port.id}`,
          message: `port "${port.id}" bind ${port.bind.kind}:${port.bind.key ?? port.bind.event ?? ""} is not on definition`,
        })
      }
    }

    const defParamKeys = new Set(definition.parameters.map((p) => p.key))
    for (const param of capability.parameters) {
      if (!defParamKeys.has(param.key)) {
        issues.push({
          code: "parameter_mismatch",
          definitionId: id,
          path: `parameters.${param.key}`,
          message: `catalog parameter "${param.key}" missing from definition`,
        })
      }
    }
    for (const key of defParamKeys) {
      if (!capability.parameters.some((p) => p.key === key)) {
        issues.push({
          code: "parameter_mismatch",
          definitionId: id,
          path: `parameters.${key}`,
          message: `definition parameter "${key}" missing from catalog`,
        })
      }
    }
  }

  const invalidIds = new Set(issues.map((i) => i.definitionId))
  return {
    ok: issues.length === 0,
    issues,
    entryCount: entries.length,
    invalidCount: invalidIds.size,
  }
}

export function isCapabilityStale(
  capability: ObjectCapability,
  catalog: CatalogValidatable,
): boolean {
  const definition = catalog.getDefinition(capability.definitionId)
  if (!definition) return true
  for (const port of capability.ports) {
    if (!bindExistsOnDefinition(definition, port.bind)) return true
  }
  return false
}
