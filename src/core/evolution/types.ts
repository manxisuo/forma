import type {
  Action,
  BehaviorDef,
  ComputedDef,
  DeclarativeObjectDefinition,
  EventDef,
  Expr,
  ParameterDef,
  StateDef,
  SvgNode,
  TimerDef,
  TransitionDef,
  Value,
} from "@/core/declarative/types"
import type { SvgAttrValue } from "@/core/declarative/svg/types"
import type { PropertyValue } from "@/core/object/descriptor"
import type { ValidationIssue } from "@/core/object/validate"

/**
 * Object evolution protocol (Phase 3).
 *
 * `ObjectEvolutionPatch` is the structural / definition-level counterpart of the Phase 1
 * `ObjectPatch` (which stays the Inspector's setProperty / invoke channel). A patch is a
 * list of small atomic ops guarded by `baseRevision`; ops are applied to a clone and the
 * result is fully re-validated before anything touches the live object.
 */
export const EVOLUTION_SCHEMA_VERSION = 1 as const

/** Child indices from the scene root; `[]` is the root node. */
export type ScenePath = number[]

/** `null` removes an optional field/key; an absent key leaves it untouched. */
export interface ParameterPatch {
  label?: string | null
  unit?: string | null
  min?: number | null
  max?: number | null
  default?: Value | null
  writable?: boolean | null
}

export interface TransitionPatch {
  from?: string
  event?: string
  to?: string
  when?: Expr | null
  actions?: Action[] | null
}

export interface ComputedPatch {
  label?: string | null
  type?: "number" | "string" | "boolean"
  expr?: Expr
}

export interface BehaviorPatch {
  label?: string
  event?: string
}

export interface TimerPatch {
  event?: string
  every?: Expr | null
  after?: Expr | null
  while?: Expr | null
  pauseAware?: boolean | null
}

export interface SceneNodePatch {
  attrs?: Record<string, SvgAttrValue | null>
  style?: Record<string, string | number | null>
  bindings?: Record<string, Expr | null>
  when?: Expr | null
  on?: { click?: string | null } | null
  text?: Expr | string | null
}

export type EvolutionOp =
  // --- declarative: parameters ---
  | { op: "set-parameter"; key: string; value: Value }
  | { op: "add-parameter"; parameter: ParameterDef; value?: Value }
  | { op: "update-parameter"; key: string; patch: ParameterPatch }
  | { op: "remove-parameter"; key: string }
  // --- declarative: states / events / transitions ---
  | { op: "add-state"; state: StateDef }
  | { op: "update-state"; id: string; label?: string }
  | { op: "remove-state"; id: string }
  | { op: "set-initial-state"; id: string }
  | { op: "add-event"; event: EventDef }
  | { op: "remove-event"; id: string }
  | { op: "add-transition"; transition: TransitionDef }
  | { op: "update-transition"; id: string; patch: TransitionPatch }
  | { op: "remove-transition"; id: string }
  // --- declarative: computed / behaviors / timers ---
  | { op: "add-computed"; computed: ComputedDef }
  | { op: "update-computed"; key: string; patch: ComputedPatch }
  | { op: "remove-computed"; key: string }
  | { op: "add-behavior"; behavior: BehaviorDef }
  | { op: "update-behavior"; id: string; patch: BehaviorPatch }
  | { op: "remove-behavior"; id: string }
  | { op: "add-timer"; timer: TimerDef }
  | { op: "update-timer"; id: string; patch: TimerPatch }
  | { op: "remove-timer"; id: string }
  // --- declarative: presentation ---
  | { op: "update-presentation"; scene: SvgNode }
  | { op: "add-scene-node"; parentPath: ScenePath; index?: number; node: SvgNode }
  | { op: "update-scene-node"; path: ScenePath; patch: SceneNodePatch }
  | { op: "remove-scene-node"; path: ScenePath }
  // --- built-in objects: maps onto the existing Adapter setProperty patch ---
  | { op: "set-property"; key: string; value: PropertyValue }

export type EvolutionOpName = EvolutionOp["op"]

export interface ObjectEvolutionPatch {
  schemaVersion: typeof EVOLUTION_SCHEMA_VERSION
  objectId: string
  /** Revision the patch was generated against; a mismatch means the object changed meanwhile. */
  baseRevision: number
  /** One-line human summary; also used as the history entry text. */
  summary: string
  ops: EvolutionOp[]
}

// ---------------------------------------------------------------------------
// Snapshots (what history stores). Definition-level only: undo/redo never rewind the
// simulation clock, current state or variables.
// ---------------------------------------------------------------------------

export interface DeclarativeSnapshot {
  kind: "declarative"
  definition: DeclarativeObjectDefinition
  parameters: Record<string, Value>
}

export interface BuiltinSnapshot {
  kind: "builtin"
  objectType: string
  /** Values of the evolvable properties only (e.g. spring mass / k / damping). */
  properties: Record<string, PropertyValue>
}

export type ObjectSnapshot = DeclarativeSnapshot | BuiltinSnapshot

export type RevisionSource =
  "create" | "llm-evolution" | "manual-patch" | "undo" | "redo" | "import"

export interface ObjectRevisionRecord {
  objectId: string
  revision: number
  parentRevision: number | null
  summary: string
  source: RevisionSource
  patch?: ObjectEvolutionPatch
  /** Object definition-level state right after this revision was created. */
  snapshot: ObjectSnapshot
  createdAt: string
}

/** The minimum an evolution needs to know about a live library object. */
export interface EvolvableObject {
  id: string
  objectType: string
  name: string
  revision: number
  /** Live domain state (DeclarativeState / SpringState / ...). Never mutated. */
  state: unknown
}

export type EvolutionFailureStage = "structure" | "target" | "conflict" | "unsupported" | "apply"

export interface EvolutionFailure {
  ok: false
  stage: EvolutionFailureStage
  issues: ValidationIssue[]
  message: string
}
