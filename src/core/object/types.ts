/** Family of interactive object used by Phase 0 experiments. */
export type ObjectKind = "geometry" | "dynamics" | "state-machine"

/**
 * Lightweight object description shared across experiments.
 * Domain behavior stays in each experiment model; this record is
 * what inspectors and a future LLM generator can reason about.
 */
export interface InteractiveObject<
  TStructure = Record<string, unknown>,
  TState = Record<string, unknown>,
> {
  id: string
  name: string
  kind: ObjectKind
  summary: string
  structure: TStructure
  properties: Record<string, number | string | boolean>
  state: TState
}

export interface PropertyRow {
  label: string
  value: string
  unit?: string
}

export interface LogEntry {
  id: number
  title: string
  detail: string
  tone?: "ok" | "reject" | "info"
}

/** Concrete domain model type. One type can have many instances (distinct ids). */
export type ObjectTypeId = "triangle" | "spring-oscillator" | "tcp-state-machine"

export const OBJECT_TYPE_IDS: readonly ObjectTypeId[] = [
  "triangle",
  "spring-oscillator",
  "tcp-state-machine",
]

export type ExperimentId = "triangle" | "spring" | "tcp"

export interface ExperimentMeta {
  id: ExperimentId
  title: string
  kind: ObjectKind
  blurb: string
}
