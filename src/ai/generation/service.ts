import type { ObjectBlueprint } from "@/core/object/blueprint"
import { createObjectFromBlueprint, type CreateObjectSuccess } from "@/core/object/factory"
import { generateObjectId } from "@/core/object/ids"
import type { ValidationIssue } from "@/core/object/validate"
import { parseGenerationResponse, type GenerationResponse } from "../contracts/generation-response"
import { buildGenerationPrompt, buildRepairMessage } from "../prompts/builder"
import { LLMError, type LLMMessage, type LLMProvider } from "../providers/types"
import { createDiagnostics, redactDiagnostics, type GenerationStage } from "./diagnostics"
import type { GenerationDiagnostics } from "./diagnostics"

export type GenerationResult =
  | {
      status: "preview"
      kind: "success" | "partial"
      requestId: string
      /** Blueprint as returned by the model (validated). */
      blueprint: ObjectBlueprint
      /** Factory output; confirm = adopt this object. */
      creation: CreateObjectSuccess
      assumptions: string[]
      warnings: string[]
      unsupported: string[]
      diagnostics: GenerationDiagnostics
    }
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
        diagnostics.blueprint = value.blueprint
        const creation = createObjectFromBlueprint(value.blueprint)
        if (creation.ok) {
          diagnostics.validationIssues = []
          enter("preview")
          const assumptions = dedupe([...value.assumptions, ...creation.assumptions])
          return finish({
            status: "preview",
            kind: value.status,
            requestId,
            blueprint: value.blueprint,
            creation,
            assumptions,
            warnings: value.warnings,
            unsupported: value.status === "partial" ? value.unsupported : [],
            diagnostics,
          })
        }
        issues = creation.issues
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
