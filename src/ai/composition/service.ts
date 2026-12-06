import { CompositeRuntime } from "@/core/composition/runtime"
import type { CompositeInstanceState, CompositeObjectDefinition } from "@/core/composition/types"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import { buildRepairMessage } from "../prompts/builder"
import { LLMError, type LLMMessage, type LLMProvider } from "../providers/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import {
  buildCompositionCapabilityCatalog,
  type CompositionCapabilityCatalog,
} from "./catalog"
import {
  createCapabilityCatalog,
  formatReuseReport,
  resolveReuseForPlannedObject,
  retrieveCapabilities,
} from "./capability"
import { parseCompositionPlannerResponse } from "./contract"
import {
  accumulateUsage,
  createCompositionDiagnostics,
  redactCompositionDiagnostics,
  type CompositionDiagnostics,
  type CompositionObjectProgress,
  type CompositionStage,
} from "./diagnostics"
import { materializePlanObjects } from "./materialize"
import { enrichPlanFromUserRequest } from "./plan-enrich"
import { validateCompositionPlan, validatePlanPortRefs } from "./plan-validate"
import { buildCompositionPlannerPrompt } from "./prompt"
import { resolveCompositionDefinition } from "./resolve"
import type { CompositionPlan, MaterializedObject } from "./types"

export interface CompositionCandidateSummary {
  name: string
  description: string
  understanding: string
  objects: Array<{
    plannedId: string
    childId: string
    label: string
    source: string
    reuseRef?: string
    portCount: number
    /** Human-readable reuse / generate rationale (Phase 4-C). */
    reuseNote?: string
  }>
  connections: Array<{
    id: string
    type: string
    from: string
    to: string
  }>
}

export type CompositionGenerationResult =
  | {
      status: "preview"
      kind: "success" | "partial"
      requestId: string
      understanding: string
      plan: CompositionPlan
      materialized: MaterializedObject[]
      definition: CompositeObjectDefinition
      /** Isolated snapshot for interactive preview; not persisted. */
      previewState: CompositeInstanceState
      summary: CompositionCandidateSummary
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
      diagnostics: CompositionDiagnostics
    }
  | {
      status: "unsupported"
      requestId: string
      reason: string
      suggestions: string[]
      diagnostics: CompositionDiagnostics
    }
  | {
      status: "clarification"
      requestId: string
      question: string
      diagnostics: CompositionDiagnostics
    }
  | {
      status: "failed"
      requestId: string
      error: string
      issues: ValidationIssue[]
      diagnostics: CompositionDiagnostics
    }
  | { status: "cancelled"; requestId: string; diagnostics: CompositionDiagnostics }

export interface CompositionGenerateOptions {
  signal?: AbortSignal
  requestId?: string
  onStage?: (stage: CompositionStage) => void
  /** Fires when a planned object starts/finishes materialization (null = idle). */
  onObjectProgress?: (info: CompositionObjectProgress | null) => void
  maxRepairs?: number
  timeoutMs?: number
  model?: string
  catalog?: CompositionCapabilityCatalog
  /** Extra declarative definitions from the user library (Definition = source of truth). */
  libraryDefinitions?: DeclarativeObjectDefinition[]
}

function makeRequestId(): string {
  return generateObjectId().replace(/^obj-/, "comp-gen-")
}

function formatLlmError(error: unknown, phase: string): string {
  if (error instanceof LLMError) {
    const status = error.status !== undefined ? ` HTTP ${error.status}` : ""
    return `${phase}失败 [${error.kind}${status}]：${error.message}`
  }
  return `${phase}失败：${error instanceof Error ? error.message : String(error)}`
}

function buildSummary(
  understanding: string,
  plan: CompositionPlan,
  materialized: MaterializedObject[],
  definition: CompositeObjectDefinition,
  reuseNotes: Map<string, string> = new Map(),
): CompositionCandidateSummary {
  return {
    name: definition.metadata.name,
    description: definition.metadata.description ?? plan.description,
    understanding,
    objects: materialized.map((item) => ({
      plannedId: item.plannedId,
      childId: item.childId,
      label: item.label,
      source: item.source,
      reuseRef: item.reuseRef,
      portCount: item.ports.length,
      reuseNote: reuseNotes.get(item.plannedId),
    })),
    connections: definition.connections.map((connection) => ({
      id: connection.id,
      type: connection.type,
      from: `${connection.from.childId}.${connection.from.portId}`,
      to: `${connection.to.childId}.${connection.to.portId}`,
    })),
  }
}

/**
 * NL → plan → materialize → resolve → validate → isolated preview.
 * Uses a single injected LLMProvider for Planner, repairs, and nested object generation.
 * Never mutates the workbench; confirm is the caller's job.
 */
export class CompositionGenerationService {
  constructor(private readonly provider: LLMProvider) {}

  async generate(
    userRequest: string,
    options: CompositionGenerateOptions = {},
  ): Promise<CompositionGenerationResult> {
    const requestId = options.requestId ?? makeRequestId()
    const diagnostics = createCompositionDiagnostics(requestId, this.provider.id)
    const maxRepairs = Math.min(Math.max(options.maxRepairs ?? 1, 0), 2)
    const signal = options.signal
    const started = Date.now()

    const enter = (stage: CompositionStage) => {
      diagnostics.stages.push(stage)
      options.onStage?.(stage)
    }
    const noteRepair = (stage: CompositionStage, reason: string) => {
      diagnostics.repairCount += 1
      diagnostics.repairLog.push({
        attempt: diagnostics.repairCount,
        stage,
        reason,
      })
      enter("repairing")
    }
    const finish = <T extends CompositionGenerationResult>(result: T): T => {
      diagnostics.latencyMs = Date.now() - started
      diagnostics.currentObject = undefined
      return { ...result, diagnostics: redactCompositionDiagnostics(diagnostics) }
    }
    const cancelled = () => {
      enter("cancelled")
      return finish({ status: "cancelled", requestId, diagnostics })
    }
    const failed = (error: string, issues: ValidationIssue[] = []) => {
      diagnostics.errors.push(error)
      diagnostics.validationIssues = issues
      enter("failed")
      return finish({ status: "failed", requestId, error, issues, diagnostics })
    }

    enter("preparing")
    const trimmed = userRequest.trim()
    if (!trimmed) return failed("请求为空：请先描述想要创建的系统")

    const capabilityCatalog = createCapabilityCatalog([], options.libraryDefinitions ?? [])
    if (options.catalog) {
      for (const template of options.catalog.templates) {
        if (!capabilityCatalog.get(template.id)) {
          capabilityCatalog.register(template.definition, { source: "declarative" })
        }
      }
    }
    const catalog: CompositionCapabilityCatalog = options.catalog
      ? { ...options.catalog }
      : buildCompositionCapabilityCatalog({
          libraryDefinitions: options.libraryDefinitions,
          userRequest: trimmed,
          capabilityCatalog,
        })
    if (!catalog.retrievalHints) {
      catalog.retrievalHints = buildCompositionCapabilityCatalog({
        userRequest: trimmed,
        capabilityCatalog,
      }).retrievalHints
    }
    diagnostics.capabilityCatalog = capabilityCatalog.snapshot()
    diagnostics.retrievalTopIds = retrieveCapabilities(capabilityCatalog, {
      text: trimmed,
      topK: 5,
    }).map((hit) => hit.capability.definitionId)

    const prompt = buildCompositionPlannerPrompt(trimmed, catalog)
    diagnostics.prompt = prompt
    const messages: LLMMessage[] = [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]

    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) return cancelled()

      enter("planning")
      let content: string
      try {
        const response = await this.provider.generate({
          messages,
          model: options.model,
          temperature: 0.2,
          responseFormat: "json",
          signal,
          timeoutMs: options.timeoutMs,
        })
        content = response.content
        diagnostics.model = response.model || options.model || diagnostics.model
        accumulateUsage(diagnostics, response.usage)
        diagnostics.rawResponse = content
      } catch (error) {
        if (error instanceof LLMError && error.kind === "aborted") return cancelled()
        if (signal?.aborted) return cancelled()
        return failed(formatLlmError(error, "规划请求"))
      }

      enter("plan-validating")
      const parsed = parseCompositionPlannerResponse(content)
      if (!parsed.ok) {
        if (attempt < maxRepairs) {
          noteRepair(
            "plan-validating",
            `JSON/契约解析失败：${parsed.issues.map((i) => i.message).join("; ")}`,
          )
          messages.push({ role: "assistant", content })
          messages.push({ role: "user", content: buildRepairMessage(parsed.issues, content) })
          continue
        }
        return failed(
          `无法解析组合规划响应（已修复 ${diagnostics.repairCount} 次）`,
          parsed.issues,
        )
      }

      diagnostics.parsed = parsed.value
      const response = parsed.value
      if (response.status === "unsupported") {
        return finish({
          status: "unsupported",
          requestId,
          reason: response.reason,
          suggestions: response.suggestions,
          diagnostics,
        })
      }
      if (response.status === "clarification") {
        return finish({
          status: "clarification",
          requestId,
          question: response.question,
          diagnostics,
        })
      }

      const planResult = validateCompositionPlan(response.plan, catalog)
      if (!planResult.ok) {
        if (attempt < maxRepairs) {
          noteRepair(
            "plan-validating",
            `CompositionPlan/ControlRule 校验失败：${planResult.issues
              .slice(0, 3)
              .map((i) => `${i.path}: ${i.message}`)
              .join("; ")}`,
          )
          messages.push({ role: "assistant", content })
          messages.push({ role: "user", content: buildRepairMessage(planResult.issues, content) })
          continue
        }
        return failed(
          `组合规划未通过校验（已修复 ${diagnostics.repairCount} 次）`,
          planResult.issues,
        )
      }

      const portIssues = validatePlanPortRefs(planResult.value)
      if (portIssues.length) {
        if (attempt < maxRepairs) {
          noteRepair(
            "plan-validating",
            `端口引用无效：${portIssues.map((i) => i.message).join("; ")}`,
          )
          messages.push({ role: "assistant", content })
          messages.push({ role: "user", content: buildRepairMessage(portIssues, content) })
          continue
        }
        return failed(
          `规划中的连接端口引用无效（已修复 ${diagnostics.repairCount} 次）`,
          portIssues,
        )
      }

      // Apply NL thresholds onto reused controllers when the planner omitted overrides.
      const plan = enrichPlanFromUserRequest(planResult.value, trimmed)
      diagnostics.plan = plan

      enter("materializing")
      diagnostics.materializationLog = []
      diagnostics.currentObject = undefined
      const materialized = await materializePlanObjects(plan, catalog, this.provider, {
        signal,
        model: options.model,
        timeoutMs: options.timeoutMs,
        onObjectStart: (info) => {
          diagnostics.currentObject = info
          options.onObjectProgress?.(info)
          options.onStage?.("materializing")
        },
        onObjectDone: (entry) => {
          diagnostics.materializationLog.push(entry)
          diagnostics.currentObject = undefined
          options.onObjectProgress?.(null)
        },
        onUsage: (usage) => accumulateUsage(diagnostics, usage),
      })
      // Keep full log even when materializePlanObjects already pushed via callback;
      // if callbacks were skipped somehow, fall back to returned log.
      if (!diagnostics.materializationLog.length && materialized.log.length) {
        diagnostics.materializationLog = [...materialized.log]
      }

      if (!materialized.ok) {
        if (signal?.aborted) return cancelled()
        diagnostics.currentObject = undefined
        return failed(materialized.error, materialized.issues)
      }

      enter("resolving")
      const resolved = resolveCompositionDefinition(plan, materialized.objects)
      if (!resolved.ok) {
        if (attempt < maxRepairs) {
          noteRepair(
            "resolving",
            `连接解析/校验失败：${resolved.issues
              .slice(0, 3)
              .map((i) => `${i.path}: ${i.message}`)
              .join("; ")}`,
          )
          messages.push({ role: "assistant", content })
          messages.push({ role: "user", content: buildRepairMessage(resolved.issues, content) })
          continue
        }
        return failed(
          `${resolved.error}（已修复 ${diagnostics.repairCount} 次）`,
          resolved.issues,
        )
      }

      enter("validating")
      const created = CompositeRuntime.create(resolved.definition, {
        name: resolved.definition.metadata.name,
        startRunning: false,
      })
      if (!created.ok) {
        return failed(`组合运行时初始化失败：${created.message}`)
      }
      const previewState = created.runtime.getSnapshot()
      created.runtime.dispose()

      diagnostics.definition = resolved.definition
      const reuseNotes = new Map<string, string>()
      for (const planned of plan.objects) {
        const resolution = resolveReuseForPlannedObject(capabilityCatalog, planned)
        const note =
          planned.source === "reuse" || materialized.objects.find((m) => m.plannedId === planned.plannedId)
            ?.source === "reuse"
            ? formatReuseReport({
                ...resolution,
                definitionId: planned.reuseRef ?? resolution.definitionId,
                shouldReuse: true,
              })
            : formatReuseReport(
                resolution.shouldReuse
                  ? { ...resolution, shouldReuse: false, warnings: [...resolution.warnings, "planner chose generate"] }
                  : resolution,
              )
        reuseNotes.set(planned.plannedId, note)
      }
      enter("preview")
      return finish({
        status: "preview",
        kind: response.status === "partial" || plan.unsupported.length ? "partial" : "success",
        requestId,
        understanding: response.understanding,
        plan,
        materialized: materialized.objects,
        definition: resolved.definition,
        previewState,
        summary: buildSummary(
          response.understanding,
          plan,
          materialized.objects,
          resolved.definition,
          reuseNotes,
        ),
        assumptions: [...response.assumptions, ...plan.assumptions],
        warnings: [...response.warnings, ...plan.warnings],
        unsupported: [...response.unsupported, ...plan.unsupported],
        diagnostics,
      })
    }
  }
}
