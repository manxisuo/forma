import {
  createObjectFromDefinition,
  type CreateDeclarativeSuccess,
} from "@/core/declarative/factory"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { validateDefinition } from "@/core/declarative/validate"
import type { ObjectBlueprint } from "@/core/object/blueprint"
import { createObjectFromBlueprint, type CreateObjectSuccess } from "@/core/object/factory"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import { parseGenerationResponse, type GenerationResponse } from "../contracts/generation-response"
import { buildGenerationPrompt, buildRepairMessage } from "../prompts/builder"
import { LLMError, type LLMMessage, type LLMProvider } from "../providers/types"
import { createDiagnostics, redactDiagnostics, type GenerationStage } from "./diagnostics"
import type { GenerationDiagnostics } from "./diagnostics"

/** Human-oriented digest of a validated definition, shown in the create preview. */
export interface DeclarativePreviewSummary {
  name: string
  description: string
  states: Array<{ id: string; label: string }>
  parameters: Array<{ key: string; label: string; value: string | number | boolean; unit?: string }>
  behaviors: Array<{ id: string; label: string }>
  counts: { states: number; events: number; transitions: number; timers: number; computed: number }
}

interface PreviewCommon {
  status: "preview"
  kind: "success" | "partial"
  requestId: string
  assumptions: string[]
  warnings: string[]
  unsupported: string[]
  diagnostics: GenerationDiagnostics
}

export type GenerationPreview =
  | (PreviewCommon & {
      target: "existing"
      /** Blueprint as returned by the model (validated). */
      blueprint: ObjectBlueprint
      /** Factory output; confirm = adopt this object. */
      creation: CreateObjectSuccess
    })
  | (PreviewCommon & {
      target: "declarative"
      /** Definition as returned by the model (validated by validateDefinition + factory). */
      definition: DeclarativeObjectDefinition
      /** Declarative factory output; confirm = adopt this object. */
      creation: CreateDeclarativeSuccess
      summary: DeclarativePreviewSummary
    })

export type GenerationResult =
  | GenerationPreview
  | {
      status: "unsupported"
      requestId: string
      reason: string
      suggestions: string[]
      diagnostics: GenerationDiagnostics
    }
  | {
      status: "clarification"
      requestId: string
      question: string
      diagnostics: GenerationDiagnostics
    }
  | {
      status: "failed"
      requestId: string
      error: string
      issues: ValidationIssue[]
      diagnostics: GenerationDiagnostics
    }
  | { status: "cancelled"; requestId: string; diagnostics: GenerationDiagnostics }

export interface GenerateOptions {
  signal?: AbortSignal
  requestId?: string
  onStage?: (stage: GenerationStage) => void
  /** Automatic repair attempts after a parse/validation failure. Default 1, capped at 2. */
  maxRepairs?: number
  timeoutMs?: number
  model?: string
}

function makeRequestId(): string {
  return generateObjectId().replace(/^obj-/, "gen-")
}

/**
 * Coordinates prompt -> provider -> parse -> validate (factory) with at most
 * a bounded number of repair retries. Never mutates user objects: it only
 * returns a preview; adopting it is the caller's explicit action.
 */
export class ObjectGenerationService {
  constructor(private readonly provider: LLMProvider) {}

  async generate(userRequest: string, options: GenerateOptions = {}): Promise<GenerationResult> {
    const requestId = options.requestId ?? makeRequestId()
    const diagnostics = createDiagnostics(requestId, this.provider.id)
    const maxRepairs = Math.min(Math.max(options.maxRepairs ?? 1, 0), 2)
    const signal = options.signal

    const enter = (stage: GenerationStage) => {
      diagnostics.stages.push(stage)
      options.onStage?.(stage)
    }
    const finish = <T extends GenerationResult>(result: T): T => {
      // Hand out a redacted copy so the UI cannot leak secrets by accident.
      return { ...result, diagnostics: redactDiagnostics(diagnostics) }
    }
    const cancelled = () => {
      enter("cancelled")
      return finish({ status: "cancelled", requestId, diagnostics } as GenerationResult)
    }
    const failed = (error: string, issues: ValidationIssue[] = []) => {
      diagnostics.errors.push(error)
      enter("failed")
      return finish({ status: "failed", requestId, error, issues, diagnostics } as GenerationResult)
    }

    enter("preparing")
    const trimmed = userRequest.trim()
    if (!trimmed) return failed("请求为空：请先描述想要创建的对象")
    const prompt = buildGenerationPrompt(trimmed)
    diagnostics.prompt = prompt

    const messages: LLMMessage[] = [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]
    const started = Date.now()

    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) return cancelled()

      enter("requesting")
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
        diagnostics.model = response.model
        diagnostics.usage = response.usage
        diagnostics.rawResponse = content
      } catch (error) {
        if (error instanceof LLMError && error.kind === "aborted") return cancelled()
        if (signal?.aborted) return cancelled()
        diagnostics.latencyMs = Date.now() - started
        return failed(error instanceof Error ? error.message : "模型调用失败")
      }
      diagnostics.latencyMs = Date.now() - started
      if (signal?.aborted) return cancelled()

      enter("parsing")
      const parsed = parseGenerationResponse(content)
      let issues: ValidationIssue[] = []
      let value: GenerationResponse | undefined
      if (parsed.ok) {
        value = parsed.value
        diagnostics.parsed = value
      } else {
        issues = parsed.issues
      }

      if (value?.status === "unsupported") {
        enter("preview")
        return finish({
          status: "unsupported",
          requestId,
          reason: value.reason,
          suggestions: value.suggestions,
          diagnostics,
        })
      }
      if (value?.status === "clarification") {
        enter("preview")
        return finish({
          status: "clarification",
          requestId,
          question: value.question,
          diagnostics,
        })
      }

      if (value && (value.status === "success" || value.status === "partial")) {
        enter("validating")
        const unsupported = value.status === "partial" ? value.unsupported : []
        if (value.target === "declarative") {
          diagnostics.definition = value.definition
          // Same bar as blueprint -> factory: full structural + semantic validation, then build.
          const checked = validateDefinition(value.definition)
          const creation = checked.ok ? createObjectFromDefinition(value.definition) : undefined
          if (creation?.ok) {
            diagnostics.validationIssues = []
            enter("preview")
            return finish({
              status: "preview",
              target: "declarative",
              kind: value.status,
              requestId,
              definition: creation.definition,
              creation,
              summary: summarizeDefinition(creation),
              assumptions: dedupe([...value.assumptions, ...creation.assumptions]),
              warnings: value.warnings,
              unsupported,
              diagnostics,
            })
          }
          issues = checked.ok ? (creation as { issues: ValidationIssue[] }).issues : checked.issues
        } else {
          diagnostics.blueprint = value.blueprint
          const creation = createObjectFromBlueprint(value.blueprint)
          if (creation.ok) {
            diagnostics.validationIssues = []
            enter("preview")
            return finish({
              status: "preview",
              target: "existing",
              kind: value.status,
              requestId,
              blueprint: value.blueprint,
              creation,
              assumptions: dedupe([...value.assumptions, ...creation.assumptions]),
              warnings: value.warnings,
              unsupported,
              diagnostics,
            })
          }
          issues = creation.issues
        }
      }

      diagnostics.validationIssues = issues
      if (attempt >= maxRepairs) {
        const detail = issues.map((i) => `${i.path || "(root)"}: ${i.message}`).join("; ")
        return failed(
          `模型输出无法通过校验${attempt > 0 ? "（已自动修复 " + attempt + " 次）" : ""}：${detail}`,
          issues,
        )
      }

      enter("repairing")
      diagnostics.repairCount += 1
      messages.push(
        { role: "assistant", content },
        { role: "user", content: buildRepairMessage(issues, content) },
      )
    }
  }
}

function dedupe(items: string[]): string[] {
  return [...new Set(items)]
}

function summarizeDefinition(creation: CreateDeclarativeSuccess): DeclarativePreviewSummary {
  const def = creation.definition
  const values = creation.state.parameters
  return {
    name: creation.name,
    description: def.metadata.description,
    states: def.states.map((s) => ({ id: s.id, label: s.label })),
    parameters: def.parameters.map((p) => ({
      key: p.key,
      label: p.label ?? p.key,
      value: values[p.key] ?? p.default ?? "",
      ...(p.unit ? { unit: p.unit } : {}),
    })),
    behaviors: def.behaviors.map((b) => ({ id: b.id, label: b.label })),
    counts: {
      states: def.states.length,
      events: def.events.length,
      transitions: def.transitions.length,
      timers: def.timers?.length ?? 0,
      computed: def.computed.length,
    },
  }
}
