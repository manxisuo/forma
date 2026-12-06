import type { ObjectPort } from "@/core/composition/types"
import type { DeclarativeObjectDefinition, Value } from "@/core/declarative/types"
import { validateDefinition } from "@/core/declarative/validate"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import type { LLMProvider, LLMUsage } from "../providers/types"
import { ObjectGenerationService } from "../generation/service"
import {
  findCatalogTemplate,
  findMatchingCatalogTemplate,
  type CatalogTemplate,
  type CompositionCapabilityCatalog,
} from "./catalog"
import type {
  CompositionMaterializationEntry,
  CompositionObjectProgress,
} from "./diagnostics"
import type { CompositionPlan, MaterializedObject, PlannedObject } from "./types"

/** Soft-reuse must not map measurement needs onto display-only templates. */
function isIncompatibleSoftReuse(planned: PlannedObject, template: CatalogTemplate): boolean {
  const need = `${planned.name} ${planned.objectType} ${planned.description}`
  const wantsMeasure = /sensor|measure|传感|测量|监测|thermometer/i.test(need)
  const isDisplay = /display|显示|readout/i.test(`${template.id} ${template.name} ${template.description}`)
  return wantsMeasure && isDisplay
}

export type MaterializeResult =
  | { ok: true; objects: MaterializedObject[]; log: CompositionMaterializationEntry[] }
  | {
      ok: false
      error: string
      issues: ValidationIssue[]
      plannedId?: string
      log: CompositionMaterializationEntry[]
    }

export interface MaterializeOptions {
  signal?: AbortSignal
  model?: string
  timeoutMs?: number
  onObjectStart?: (info: CompositionObjectProgress) => void
  onObjectDone?: (entry: CompositionMaterializationEntry) => void
  /** Forward provider-reported usage from nested ObjectGenerationService calls. */
  onUsage?: (usage: LLMUsage) => void
}

function clonePorts(ports: PlannedObject["ports"]): ObjectPort[] {
  return ports.map((port) => structuredClone(port))
}

function layoutForIndex(index: number): { x: number; y: number } {
  const col = index % 3
  const row = Math.floor(index / 3)
  return { x: 24 + col * 240, y: 24 + row * 180 }
}

/**
 * Apply planned parameterOverrides onto definition parameter defaults / initial.parameters.
 * Returns issues when keys are unknown or types/ranges do not match.
 */
export function applyParameterOverrides(
  definition: DeclarativeObjectDefinition,
  overrides: Record<string, string | number | boolean> | undefined,
  pathPrefix: string,
): { ok: true; definition: DeclarativeObjectDefinition } | { ok: false; issues: ValidationIssue[] } {
  if (!overrides || Object.keys(overrides).length === 0) {
    return { ok: true, definition }
  }
  const next = structuredClone(definition)
  const issues: ValidationIssue[] = []
  const initialParameters = { ...(next.initial.parameters ?? {}) }

  for (const [key, value] of Object.entries(overrides)) {
    const param = next.parameters.find((item) => item.key === key)
    if (!param) {
      issues.push({
        code: "unknown_reference",
        path: `${pathPrefix}.parameterOverrides.${key}`,
        message: `parameter "${key}" is not declared on the definition`,
      })
      continue
    }
    if (typeof value !== param.type) {
      issues.push({
        code: "type_mismatch",
        path: `${pathPrefix}.parameterOverrides.${key}`,
        message: `expected ${param.type}, got ${typeof value}`,
      })
      continue
    }
    if (param.type === "number" && typeof value === "number") {
      if (typeof param.min === "number" && value < param.min) {
        issues.push({
          code: "out_of_range",
          path: `${pathPrefix}.parameterOverrides.${key}`,
          message: `value ${value} < min ${param.min}`,
        })
        continue
      }
      if (typeof param.max === "number" && value > param.max) {
        issues.push({
          code: "out_of_range",
          path: `${pathPrefix}.parameterOverrides.${key}`,
          message: `value ${value} > max ${param.max}`,
        })
        continue
      }
    }
    param.default = value as Value
    initialParameters[key] = value as Value
  }

  if (issues.length) return { ok: false, issues }
  next.initial = { ...next.initial, parameters: initialParameters }
  return { ok: true, definition: next }
}

async function materializeOne(
  planned: PlannedObject,
  index: number,
  total: number,
  catalog: CompositionCapabilityCatalog,
  provider: LLMProvider,
  options: MaterializeOptions,
): Promise<
  | { ok: true; object: MaterializedObject; entry: CompositionMaterializationEntry }
  | { ok: false; error: string; issues: ValidationIssue[]; entry: CompositionMaterializationEntry }
> {
  const started = Date.now()
  const childId = planned.plannedId.replace(/[^a-zA-Z0-9_-]/g, "-") || `child-${index}`
  const ports = clonePorts(planned.ports)
  const progress: CompositionObjectProgress = {
    plannedId: planned.plannedId,
    name: planned.name,
    source: planned.source,
    index,
    total,
    reuseRef: planned.reuseRef,
  }
  options.onObjectStart?.(progress)

  const fail = (error: string, issues: ValidationIssue[] = []) => {
    const entry: CompositionMaterializationEntry = {
      plannedId: planned.plannedId,
      name: planned.name,
      source: planned.source,
      reuseRef: planned.reuseRef,
      ok: false,
      error,
      latencyMs: Date.now() - started,
    }
    options.onObjectDone?.(entry)
    return { ok: false as const, error, issues, entry }
  }

  const finishFromTemplate = (
    template: CatalogTemplate,
    source: PlannedObject["source"],
    reuseRef: string | undefined,
  ) => {
    const definition = structuredClone(template.definition)
    definition.definitionId = `${template.id}-${generateObjectId().slice(-6)}`
    const overridden = applyParameterOverrides(
      definition,
      planned.parameterOverrides,
      `objects.${planned.plannedId}`,
    )
    if (!overridden.ok) {
      return fail(`参数覆盖失败 [${planned.plannedId}]「${planned.name}」`, overridden.issues)
    }
    const validated = validateDefinition(overridden.definition)
    if (!validated.ok) {
      return fail(`定义校验失败 [${planned.plannedId}]「${planned.name}」`, validated.issues)
    }
    const entry: CompositionMaterializationEntry = {
      plannedId: planned.plannedId,
      name: planned.name,
      source,
      reuseRef,
      ok: true,
      latencyMs: Date.now() - started,
    }
    options.onObjectDone?.(entry)
    return {
      ok: true as const,
      object: {
        plannedId: planned.plannedId,
        childId,
        label: planned.name,
        source,
        reuseRef,
        definition: validated.definition,
        ports,
        layout: layoutForIndex(index),
      },
      entry,
    }
  }

  if (planned.source === "reuse") {
    const template = planned.reuseRef
      ? findCatalogTemplate(catalog, planned.reuseRef)
      : undefined
    if (!template) {
      return fail(`复用失败 [${planned.plannedId}]：模板不存在 ${planned.reuseRef ?? "(missing)"}`, [
        {
          code: "unknown_reference",
          path: `objects.${planned.plannedId}.reuseRef`,
          message: `unknown template ${planned.reuseRef}`,
        },
      ])
    }
    return finishFromTemplate(template, "reuse", planned.reuseRef)
  }

  // Prefer catalog reuse even when the planner said generate (ports are composition-level).
  const catalogMatch = findMatchingCatalogTemplate(catalog, planned)
  if (
    catalogMatch &&
    !planned.generationSpec?.definition &&
    !isIncompatibleSoftReuse(planned, catalogMatch)
  ) {
    return finishFromTemplate(catalogMatch, "reuse", catalogMatch.id)
  }

  // generate
  const embedded = planned.generationSpec?.definition
  if (embedded) {
    const definition = structuredClone(embedded)
    const overridden = applyParameterOverrides(
      definition,
      planned.parameterOverrides,
      `objects.${planned.plannedId}`,
    )
    if (!overridden.ok) {
      return fail(
        `参数覆盖失败 [${planned.plannedId}]「${planned.name}」`,
        overridden.issues,
      )
    }
    const validated = validateDefinition(overridden.definition)
    if (!validated.ok) {
      return fail(`嵌入定义校验失败 [${planned.plannedId}]「${planned.name}」`, validated.issues)
    }
    const entry: CompositionMaterializationEntry = {
      plannedId: planned.plannedId,
      name: planned.name,
      source: "generate",
      ok: true,
      latencyMs: Date.now() - started,
    }
    options.onObjectDone?.(entry)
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
      entry,
    }
  }

  const request = buildDeclarativeGenerationRequest(planned)
  const service = new ObjectGenerationService(provider)
  const result = await service.generate(request, {
    signal: options.signal,
    maxRepairs: 1,
    model: options.model,
    timeoutMs: options.timeoutMs,
  })
  if (result.diagnostics.usage) options.onUsage?.(result.diagnostics.usage)

  if (result.status === "cancelled") {
    return fail(`对象生成已取消 [${planned.plannedId}]「${planned.name}」`)
  }
  if (result.status === "unsupported" || result.status === "clarification") {
    return fail(
      result.status === "unsupported"
        ? `无法生成 [${planned.plannedId}]「${planned.name}」：${result.reason}`
        : `生成需要澄清 [${planned.plannedId}]「${planned.name}」：${result.question}`,
    )
  }
  if (result.status === "failed") {
    return fail(
      `对象生成失败 [${planned.plannedId}]「${planned.name}」：${result.error}`,
      result.issues,
    )
  }
  if (result.target !== "declarative") {
    return fail(`「${planned.name}」[${planned.plannedId}] 生成了内置对象，Composition 仅支持声明式子对象`, [
      {
        code: "domain_invalid",
        path: planned.plannedId,
        message: "built-in objects cannot be composition children",
      },
    ])
  }

  const overridden = applyParameterOverrides(
    structuredClone(result.definition),
    planned.parameterOverrides,
    `objects.${planned.plannedId}`,
  )
  if (!overridden.ok) {
    return fail(`参数覆盖失败 [${planned.plannedId}]「${planned.name}」`, overridden.issues)
  }
  const validated = validateDefinition(overridden.definition)
  if (!validated.ok) {
    return fail(`生成定义校验失败 [${planned.plannedId}]「${planned.name}」`, validated.issues)
  }

  const entry: CompositionMaterializationEntry = {
    plannedId: planned.plannedId,
    name: planned.name,
    source: "generate",
    ok: true,
    latencyMs: Date.now() - started,
  }
  options.onObjectDone?.(entry)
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
    entry,
  }
}

/**
 * Nested ObjectGenerationService must only see DeclarativeObjectDefinition needs.
 * Ports / binds are composition-level and confuse the single-object generator.
 */
export function buildDeclarativeGenerationRequest(planned: PlannedObject): string {
  const raw = planned.generationSpec?.request?.trim() ?? ""
  const cleaned = raw
    .replace(/输出端口|输入端口|数据端口|控制端口|绑定到\s*parameter[:：]?\w+|port\s*bind(?:ing)?|ObjectPort/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
  const paramHints = Object.entries(planned.parameterOverrides ?? {})
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(", ")
  return [
    `创建一个声明式对象（target: "declarative"）：${planned.name}。`,
    planned.description,
    cleaned && cleaned !== planned.description ? `补充需求：${cleaned}` : "",
    paramHints ? `参数取值：${paramHints}` : "",
    "只生成 DeclarativeObjectDefinition（参数/变量/状态/转移/场景）。不要描述组合端口、Connection 或 Adapter。",
    "可用可写 number 参数表达传感值（例如 humidity / temperature）；控制器用变量接收外部写入的数值。",
  ]
    .filter(Boolean)
    .join(" ")
}

/**
 * Materialize all planned objects serially on the given provider (same instance as Planner).
 * On any failure, returns error and does not leave partial formal instances.
 */
export async function materializePlanObjects(
  plan: CompositionPlan,
  catalog: CompositionCapabilityCatalog,
  provider: LLMProvider,
  options: MaterializeOptions = {},
): Promise<MaterializeResult> {
  const objects: MaterializedObject[] = []
  const usedChildIds = new Set<string>()
  const log: CompositionMaterializationEntry[] = []
  const total = plan.objects.length

  for (let index = 0; index < plan.objects.length; index += 1) {
    if (options.signal?.aborted) {
      return { ok: false, error: "已取消", issues: [], log }
    }
    const planned = plan.objects[index]
    const result = await materializeOne(planned, index, total, catalog, provider, options)
    log.push(result.entry)
    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        issues: result.issues,
        plannedId: planned.plannedId,
        log,
      }
    }
    let childId = result.object.childId
    if (usedChildIds.has(childId)) {
      childId = `${childId}-${index}`
    }
    usedChildIds.add(childId)
    objects.push({ ...result.object, childId })
  }

  return { ok: true, objects, log }
}
