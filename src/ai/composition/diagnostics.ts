import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { ValidationIssue } from "@/core/object/validate"
import type { GenerationPrompt } from "../prompts/builder"
import type { LLMUsage } from "../providers/types"
import { redactDeep, redactSecrets } from "../redact"
import type { CompositionPlannerResponse } from "./contract"
import type { CompositionPlan, PlannedObjectSource } from "./types"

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

export interface CompositionObjectProgress {
  plannedId: string
  name: string
  source: PlannedObjectSource
  index: number
  total: number
  reuseRef?: string
}

export interface CompositionMaterializationEntry {
  plannedId: string
  name: string
  source: PlannedObjectSource
  reuseRef?: string
  ok: boolean
  error?: string
  latencyMs?: number
}

export interface CompositionRepairEntry {
  attempt: number
  stage: CompositionStage
  reason: string
}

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
  /** Accumulated API usage when the provider reports it (never estimated). */
  usage?: LLMUsage
  repairCount: number
  repairLog: CompositionRepairEntry[]
  /** Object currently being materialized (cleared when materialization ends). */
  currentObject?: CompositionObjectProgress
  materializationLog: CompositionMaterializationEntry[]
  errors: string[]
  stages: CompositionStage[]
  /** Phase 4-C: derived capability catalog snapshot at generate time. */
  capabilityCatalog?: {
    entryCount: number
    definitionIds: string[]
    lastUpdatedAt: number | null
    sources: Record<string, number>
  }
  retrievalTopIds?: string[]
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
    repairLog: [],
    materializationLog: [],
    errors: [],
    stages: [],
  }
}

/** Sum provider-reported usage fields; omit keys that were never reported. */
export function accumulateUsage(
  diagnostics: CompositionDiagnostics,
  usage?: LLMUsage,
): void {
  if (!usage) return
  const prev = diagnostics.usage
  if (!prev) {
    diagnostics.usage = { ...usage }
    return
  }
  const sum = (a?: number, b?: number) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0)
  diagnostics.usage = {
    promptTokens: sum(prev.promptTokens, usage.promptTokens),
    completionTokens: sum(prev.completionTokens, usage.completionTokens),
    totalTokens: sum(prev.totalTokens, usage.totalTokens),
  }
}

export function redactCompositionDiagnostics(
  diagnostics: CompositionDiagnostics,
): CompositionDiagnostics {
  const copy = redactDeep(diagnostics)
  copy.errors = copy.errors.map(redactSecrets)
  copy.repairLog = copy.repairLog.map((entry) => ({
    ...entry,
    reason: redactSecrets(entry.reason),
  }))
  copy.materializationLog = copy.materializationLog.map((entry) => ({
    ...entry,
    error: entry.error ? redactSecrets(entry.error) : undefined,
  }))
  return copy
}
