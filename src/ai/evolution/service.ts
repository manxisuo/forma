import { buildEvolutionCandidate, type EvolutionCandidate } from "@/core/evolution/engine"
import {
  EVOLUTION_SCHEMA_VERSION,
  type EvolvableObject,
  type ObjectEvolutionPatch,
} from "@/core/evolution/types"
import { generateObjectId } from "@/core/object/ids"
import { formatIssues, type ValidationIssue } from "@/core/object/validate"
import { buildRepairMessage } from "../prompts/builder"
import { LLMError, type LLMMessage, type LLMProvider, type LLMUsage } from "../providers/types"
import { redactDeep, redactSecrets } from "../redact"
import { parseEvolutionResponse, type EvolutionResponse } from "./contract"
import { buildEvolutionContext, buildEvolutionPrompt } from "./prompt"

export type EvolutionStage =
  | "preparing"
  | "requesting"
  | "parsing"
  | "validating"
  | "repairing"
  | "preview"
  | "failed"
  | "cancelled"

export interface EvolutionDiagnostics {
  requestId: string
  provider: string
  model?: string
  startedAt: string
  /** Last raw model response (redacted). */
  rawResponse?: string
  parsed?: EvolutionResponse
  validationIssues: ValidationIssue[]
  latencyMs?: number
  usage?: LLMUsage
  repairCount: number
  errors: string[]
  stages: EvolutionStage[]
}

interface PreviewCommon {
  status: "preview"
  kind: "success" | "partial"
  requestId: string
  /** The validated patch (objectId / baseRevision stamped by Forma). */
  patch: ObjectEvolutionPatch
  /** Engine output: candidate state, snapshots and structured diff. Not applied yet. */
  candidate: EvolutionCandidate
  understanding: string
  plan: string[]
  assumptions: string[]
  warnings: string[]
  unsupported: string[]
  diagnostics: EvolutionDiagnostics
}

export type EvolutionResult =
  | PreviewCommon
  | {
      status: "unsupported"
      requestId: string
      reason: string
      suggestions: string[]
      diagnostics: EvolutionDiagnostics
    }
  | {
      status: "clarification"
      requestId: string
      question: string
      diagnostics: EvolutionDiagnostics
    }
  | {
      status: "failed"
      requestId: string
      error: string
      issues: ValidationIssue[]
      diagnostics: EvolutionDiagnostics
    }
  | { status: "cancelled"; requestId: string; diagnostics: EvolutionDiagnostics }

export interface EvolveOptions {
  signal?: AbortSignal
  requestId?: string
  onStage?: (stage: EvolutionStage) => void
  /** Automatic repair attempts after a parse/validation failure. Default 1, capped at 2. */
  maxRepairs?: number
  timeoutMs?: number
  model?: string
}

function makeRequestId(): string {
  return generateObjectId().replace(/^obj-/, "evo-")
}

/**
 * prompt -> provider -> parse -> stamp objectId/baseRevision -> engine (apply on a clone,
 * validate, diff), with a bounded number of repair retries. It only ever returns a preview:
 * adopting it is the caller's explicit confirm, which re-checks the revision again.
 */
export class ObjectEvolutionService {
  constructor(private readonly provider: LLMProvider) {}

  async evolve(
    object: EvolvableObject,
    userRequest: string,
    options: EvolveOptions = {},
  ): Promise<EvolutionResult> {
    const requestId = options.requestId ?? makeRequestId()
    const diagnostics: EvolutionDiagnostics = {
      requestId,
      provider: this.provider.id,
      startedAt: new Date().toISOString(),
      validationIssues: [],
      repairCount: 0,
      errors: [],
      stages: [],
    }
    const maxRepairs = Math.min(Math.max(options.maxRepairs ?? 1, 0), 2)
    const signal = options.signal

    const enter = (stage: EvolutionStage) => {
      diagnostics.stages.push(stage)
      options.onStage?.(stage)
    }
    const finish = <T extends EvolutionResult>(result: T): T => ({
      ...result,
      diagnostics: redactDiag(diagnostics),
    })
    const cancelled = (): EvolutionResult => {
      enter("cancelled")
      return finish({ status: "cancelled", requestId, diagnostics })
    }
    const failed = (error: string, issues: ValidationIssue[] = []): EvolutionResult => {
      diagnostics.errors.push(error)
      enter("failed")
      return finish({ status: "failed", requestId, error, issues, diagnostics })
    }

    enter("preparing")
    const trimmed = userRequest.trim()
    if (!trimmed) return failed("请求为空：请先描述想要如何修改对象")
    const prompt = buildEvolutionPrompt(buildEvolutionContext(object), trimmed)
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
          temperature: 0.1,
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
      const parsed = parseEvolutionResponse(content)
      let issues: ValidationIssue[] = []
      if (parsed.ok) {
        const value = parsed.value
        diagnostics.parsed = value
        if (value.status === "unsupported") {
          enter("preview")
          return finish({
            status: "unsupported",
            requestId,
            reason: value.reason,
            suggestions: value.suggestions,
            diagnostics,
          })
        }
        if (value.status === "clarification") {
          enter("preview")
          return finish({
            status: "clarification",
            requestId,
            question: value.question,
            diagnostics,
          })
        }

        enter("validating")
        const patch = {
          schemaVersion: EVOLUTION_SCHEMA_VERSION,
          objectId: object.id,
          baseRevision: object.revision,
          summary: value.patch.summary,
          ops: value.patch.ops,
        }
        const built = buildEvolutionCandidate(object, patch)
        if (built.ok) {
          diagnostics.validationIssues = []
          enter("preview")
          return finish({
            status: "preview",
            kind: value.status,
            requestId,
            patch: built.patch,
            candidate: built,
            understanding: value.understanding,
            plan: value.plan,
            assumptions: value.assumptions,
            warnings: value.warnings,
            unsupported: value.status === "partial" ? value.unsupported : [],
            diagnostics,
          })
        }
        issues = built.issues
        if (built.stage === "unsupported") {
          // Not repairable: the model asked for something the object type cannot do.
          diagnostics.validationIssues = issues
          enter("preview")
          return finish({
            status: "unsupported",
            requestId,
            reason: `该对象不支持这项修改：${built.message}`,
            suggestions: issues
              .map((item) => item.hint)
              .filter((hint): hint is string => Boolean(hint)),
            diagnostics,
          })
        }
      } else {
        issues = parsed.issues
      }

      diagnostics.validationIssues = issues
      if (attempt >= maxRepairs) {
        return failed(
          `模型输出无法通过校验${attempt > 0 ? `（已自动修复 ${attempt} 次）` : ""}：${formatIssues(issues)}`,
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

function redactDiag(diagnostics: EvolutionDiagnostics): EvolutionDiagnostics {
  const copy = redactDeep(diagnostics)
  copy.errors = copy.errors.map(redactSecrets)
  return copy
}
