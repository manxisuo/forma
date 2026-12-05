import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import type { ObjectBlueprint } from "@/core/object/blueprint"
import type { ValidationIssue } from "@/core/object/validate"
import type { GenerationResponse } from "../contracts/generation-response"
import type { GenerationPrompt } from "../prompts/builder"
import type { LLMUsage } from "../providers/types"
import { redactDeep, redactSecrets } from "../redact"

export type GenerationStage =
  | "preparing"
  | "requesting"
  | "parsing"
  | "validating"
  | "repairing"
  | "preview"
  | "failed"
  | "cancelled"

export interface GenerationDiagnostics {
  requestId: string
  provider: string
  model?: string
  startedAt: string
  prompt?: GenerationPrompt
  /** Last raw model response (redacted). */
  rawResponse?: string
  parsed?: GenerationResponse
  blueprint?: ObjectBlueprint
  definition?: DeclarativeObjectDefinition
  validationIssues: ValidationIssue[]
  latencyMs?: number
  usage?: LLMUsage
  repairCount: number
  errors: string[]
  stages: GenerationStage[]
}

export function createDiagnostics(requestId: string, provider: string): GenerationDiagnostics {
  return {
    requestId,
    provider,
    startedAt: new Date().toISOString(),
    validationIssues: [],
    repairCount: 0,
    errors: [],
    stages: [],
  }
}

/**
 * Copy safe to show in the UI or copy to the clipboard: secret-like strings removed.
 * Uses redactDeep (not structuredClone) so Vue reactive Proxies from the workbench
 * do not throw DataCloneError during the diagnostics panel render.
 */
export function redactDiagnostics(diagnostics: GenerationDiagnostics): GenerationDiagnostics {
  const copy = redactDeep(diagnostics)
  copy.errors = copy.errors.map(redactSecrets)
  return copy
}
