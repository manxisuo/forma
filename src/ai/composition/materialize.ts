import type { ObjectPort } from "@/core/composition/types"
import { validateDefinition } from "@/core/declarative/validate"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import type { LLMProvider } from "../providers/types"
import { ObjectGenerationService } from "../generation/service"
import {
  findCatalogTemplate,
  type CompositionCapabilityCatalog,
} from "./catalog"
import type { CompositionPlan, MaterializedObject, PlannedObject } from "./types"

export type MaterializeResult =
  | { ok: true; objects: MaterializedObject[] }
  | { ok: false; error: string; issues: ValidationIssue[]; plannedId?: string }

function clonePorts(ports: PlannedObject["ports"]): ObjectPort[] {
  return ports.map((port) => structuredClone(port))
}

function layoutForIndex(index: number): { x: number; y: number } {
  const col = index % 3
  const row = Math.floor(index / 3)
  return { x: 24 + col * 240, y: 24 + row * 180 }
}

async function materializeOne(
  planned: PlannedObject,
  index: number,
  catalog: CompositionCapabilityCatalog,
  provider: LLMProvider,
  signal?: AbortSignal,
): Promise<{ ok: true; object: MaterializedObject } | { ok: false; error: string; issues: ValidationIssue[] }> {
  const childId = planned.plannedId.replace(/[^a-zA-Z0-9_-]/g, "-") || `child-${index}`
  const ports = clonePorts(planned.ports)

  if (planned.source === "reuse") {
    const template = planned.reuseRef
      ? findCatalogTemplate(catalog, planned.reuseRef)
      : undefined
    if (!template) {
      return {
        ok: false,
        error: `复用目标不存在：${planned.reuseRef ?? "(missing)"}`,
        issues: [
          {
            code: "unknown_reference",
            path: `objects.${planned.plannedId}.reuseRef`,
            message: `unknown template ${planned.reuseRef}`,
          },
        ],
      }
    }
    const definition = structuredClone(template.definition)
    definition.definitionId = `${template.id}-${generateObjectId().slice(-6)}`
    const validated = validateDefinition(definition)
    if (!validated.ok) {
      return { ok: false, error: `复用定义校验失败：${planned.name}`, issues: validated.issues }
    }
    return {
      ok: true,
      object: {
        plannedId: planned.plannedId,
        childId,
        label: planned.name,
        source: "reuse",
        reuseRef: planned.reuseRef,
        definition: validated.definition,
        ports,
        layout: layoutForIndex(index),
      },
    }
  }

  // generate
  const embedded = planned.generationSpec?.definition
  if (embedded) {
    const definition = structuredClone(embedded)
    const validated = validateDefinition(definition)
    if (!validated.ok) {
      return { ok: false, error: `嵌入定义校验失败：${planned.name}`, issues: validated.issues }
    }
    return {
      ok: true,
      object: {
        plannedId: planned.plannedId,
        childId,
        label: planned.name,
        source: "generate",
        definition: validated.definition,
        ports,
        layout: layoutForIndex(index),
      },
    }
  }

  const request =
    planned.generationSpec?.request?.trim() ||
    `创建一个声明式对象：${planned.name}。${planned.description}`
  const service = new ObjectGenerationService(provider)
  const result = await service.generate(request, { signal, maxRepairs: 1 })
  if (result.status === "cancelled") {
    return { ok: false, error: "对象生成已取消", issues: [] }
  }
  if (result.status === "unsupported" || result.status === "clarification") {
    return {
      ok: false,
      error:
        result.status === "unsupported"
          ? `无法生成「${planned.name}」：${result.reason}`
          : `生成「${planned.name}」需要澄清：${result.question}`,
      issues: [],
    }
  }
  if (result.status === "failed") {
    return { ok: false, error: `生成「${planned.name}」失败：${result.error}`, issues: result.issues }
  }
  if (result.target !== "declarative") {
    return {
      ok: false,
      error: `「${planned.name}」生成了内置对象，Composition 目前仅支持声明式子对象`,
      issues: [
        {
          code: "domain_invalid",
          path: planned.plannedId,
          message: "built-in objects cannot be composition children",
        },
      ],
    }
  }
  return {
    ok: true,
    object: {
      plannedId: planned.plannedId,
      childId,
      label: planned.name,
      source: "generate",
      definition: structuredClone(result.definition),
      ports,
      layout: layoutForIndex(index),
    },
  }
}

/**
 * Materialize all planned objects serially. On any failure, returns error and does not
 * leave partial formal instances (all work is in-memory until confirm).
 */
export async function materializePlanObjects(
  plan: CompositionPlan,
  catalog: CompositionCapabilityCatalog,
  provider: LLMProvider,
  signal?: AbortSignal,
): Promise<MaterializeResult> {
  const objects: MaterializedObject[] = []
  const usedChildIds = new Set<string>()

  for (let index = 0; index < plan.objects.length; index += 1) {
    if (signal?.aborted) {
      return { ok: false, error: "已取消", issues: [] }
    }
    const planned = plan.objects[index]
    const result = await materializeOne(planned, index, catalog, provider, signal)
    if (!result.ok) {
      return { ok: false, error: result.error, issues: result.issues, plannedId: planned.plannedId }
    }
    let childId = result.object.childId
    if (usedChildIds.has(childId)) {
      childId = `${childId}-${index}`
    }
    usedChildIds.add(childId)
    objects.push({ ...result.object, childId })
  }

  return { ok: true, objects }
}
