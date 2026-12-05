import type {
  CompositeChild,
  CompositeObjectDefinition,
  ObjectConnection,
} from "@/core/composition/types"
import { COMPOSITION_SCHEMA_VERSION } from "@/core/composition/types"
import { validateComposition } from "@/core/composition/validate"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import type { CompositionPlan, MaterializedObject } from "./types"

export type ResolveResult =
  | { ok: true; definition: CompositeObjectDefinition }
  | { ok: false; error: string; issues: ValidationIssue[] }

/**
 * Map planned connections onto materialized childIds/ports and build a CompositeObjectDefinition.
 * Every connection is left for validateComposition to check direction/type/ownership.
 */
export function resolveCompositionDefinition(
  plan: CompositionPlan,
  materialized: MaterializedObject[],
): ResolveResult {
  const byPlanned = new Map(materialized.map((item) => [item.plannedId, item]))
  const issues: ValidationIssue[] = []

  const children: CompositeChild[] = materialized.map((item) => ({
    childId: item.childId,
    label: item.label,
    definition: structuredClone(item.definition),
    ports: structuredClone(item.ports),
    layout: item.layout,
  }))

  const connections: ObjectConnection[] = []
  for (const planned of plan.connections) {
    const source = byPlanned.get(planned.sourceObjectId)
    const target = byPlanned.get(planned.targetObjectId)
    if (!source || !target) {
      issues.push({
        code: "unknown_reference",
        path: planned.plannedId,
        message: `connection references missing object (${planned.sourceObjectId} → ${planned.targetObjectId})`,
      })
      continue
    }
    if (!source.ports.some((port) => port.id === planned.sourcePort)) {
      issues.push({
        code: "unknown_reference",
        path: `${planned.plannedId}.sourcePort`,
        message: `port "${planned.sourcePort}" not on materialized "${source.childId}"`,
      })
      continue
    }
    if (!target.ports.some((port) => port.id === planned.targetPort)) {
      issues.push({
        code: "unknown_reference",
        path: `${planned.plannedId}.targetPort`,
        message: `port "${planned.targetPort}" not on materialized "${target.childId}"`,
      })
      continue
    }
    connections.push({
      id: planned.plannedId || `conn-${generateObjectId().slice(-6)}`,
      type: planned.type,
      from: { childId: source.childId, portId: planned.sourcePort },
      to: { childId: target.childId, portId: planned.targetPort },
      rules: planned.rules ? structuredClone(planned.rules) : undefined,
      eventMap: planned.eventMap ? structuredClone(planned.eventMap) : undefined,
      enabled: true,
    })
  }

  if (issues.length) {
    return { ok: false, error: "连接端口解析失败", issues }
  }

  const definition: CompositeObjectDefinition = {
    schemaVersion: COMPOSITION_SCHEMA_VERSION,
    compositionId: `comp-${generateObjectId().slice(-8)}`,
    metadata: {
      name: plan.name,
      description: plan.description,
    },
    children,
    connections,
  }

  const validated = validateComposition(definition)
  if (!validated.ok || !validated.definition) {
    return { ok: false, error: "组合定义校验失败", issues: validated.issues }
  }

  return { ok: true, definition: validated.definition }
}
