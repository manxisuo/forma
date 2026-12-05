import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { ValidationIssue } from "@/core/object/validate"
import type { GenerationPrompt } from "../prompts/builder"
import { redactDeep, redactSecrets } from "../redact"
import type { CompositionPlannerResponse } from "./contract"
import type { CompositionPlan } from "./types"

export type CompositionStage =
  | "preparing"
  | "planning"
  | "plan-validating"
  | "materializing"
  | "resolving"
  | "validating"
  | "preview"
  | "repairing"
  | "failed"
  | "cancelled"

export interface CompositionDiagnostics {
  requestId: string
  provider: string
  model?: string
  startedAt: string
  prompt?: GenerationPrompt
  rawResponse?: string
  parsed?: CompositionPlannerResponse
  plan?: CompositionPlan
  definition?: CompositeObjectDefinition
  validationIssues: ValidationIssue[]
  latencyMs?: number
  repairCount: number
  errors: string[]
  stages: CompositionStage[]
}

export function createCompositionDiagnostics(
  requestId: string,
  provider: string,
): CompositionDiagnostics {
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

export function redactCompositionDiagnostics(
  diagnostics: CompositionDiagnostics,
): CompositionDiagnostics {
  const copy = redactDeep(diagnostics)
  copy.errors = copy.errors.map(redactSecrets)
  return copy
}
