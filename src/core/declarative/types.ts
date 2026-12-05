import type { SvgNode } from "./svg/types"

export type { SvgNode } from "./svg/types"

export type ValueType = "number" | "string" | "boolean"
export type Value = number | string | boolean

export const ARITH_OPS = ["add", "sub", "mul", "div", "mod"] as const
export const COMPARE_OPS = ["eq", "neq", "gt", "gte", "lt", "lte"] as const
export const UNARY_OPS = ["neg", "not"] as const
export const LOGIC_OPS = ["and", "or"] as const
export const MATH_FUNCTIONS = [
  "abs",
  "min",
  "max",
  "round",
  "floor",
  "ceil",
  "sqrt",
  "pow",
  "sin",
  "cos",
  "tan",
] as const

export type ArithOp = (typeof ARITH_OPS)[number]
export type CompareOp = (typeof COMPARE_OPS)[number]
export type UnaryOp = (typeof UNARY_OPS)[number]
export type LogicOp = (typeof LOGIC_OPS)[number]
export type MathFunction = (typeof MATH_FUNCTIONS)[number]

/** Expression AST. Data only; evaluated by a hand-written interpreter (no eval). */
export type Expr =
  | { op: "const"; value: Value }
  | { op: "var"; name: string }
  | { op: ArithOp; args: Expr[] }
  | { op: UnaryOp; arg: Expr }
  | { op: CompareOp; left: Expr; right: Expr }
  | { op: LogicOp; args: Expr[] }
  | { op: "if"; cond: Expr; then: Expr; else: Expr }
  | { op: "call"; name: MathFunction; args: Expr[] }

export type Action =
  | { op: "set"; path: string; value: Expr }
  | { op: "inc" | "dec"; path: string; by?: Expr }
  | { op: "emit"; event: string }
  | { op: "reset" }

export interface ParameterDef {
  key: string
  type: ValueType
  label?: string
  default?: Value
  min?: number
  max?: number
  unit?: string
  writable?: boolean
}

export interface VariableDef {
  key: string
  type: ValueType
  label?: string
}

export interface StateDef {
  id: string
  label: string
}

export interface ComputedDef {
  key: string
  type: ValueType
  label?: string
  expr: Expr
}

export interface EventDef {
  id: string
  label: string
}

export interface TransitionDef {
  id?: string
  from: string
  event: string
  to: string
  when?: Expr
  actions?: Action[]
}

export interface BehaviorDef {
  id: string
  label: string
  /** Declared event, or a system event ($pause / $resume / $reset). */
  event: string
}

/**
 * Timer semantics (all durations in seconds of simulated time):
 * - `after`: one-shot per state entry; fires when elapsedInState >= after.
 * - `every`: periodic; fires each time `every` seconds have accumulated.
 * - `while`: optional boolean gate; the timer only advances/fires while true.
 * - `pauseAware` (default true): when false an `every` timer keeps accumulating while paused.
 */
export interface TimerDef {
  id: string
  event: string
  every?: Expr
  after?: Expr
  while?: Expr
  pauseAware?: boolean
}

export interface DeclarativeObjectDefinition {
  schemaVersion: 1
  definitionId: string
  metadata: { name: string; description: string; category?: string }
  parameters: ParameterDef[]
  variables: VariableDef[]
  states: StateDef[]
  initial: {
    state: string
    variables: Record<string, Value>
    parameters?: Record<string, Value>
    /** Whether the runtime starts running. Defaults to false. */
    running?: boolean
  }
  computed: ComputedDef[]
  events: EventDef[]
  transitions: TransitionDef[]
  behaviors: BehaviorDef[]
  timers?: TimerDef[]
  presentation: { scene: SvgNode }
}

export interface HistoryEntry {
  t: number
  from: string
  to: string
  event: string
}

export interface TimerState {
  /** `after` timers already fired in the current state entry. */
  fired: Record<string, boolean>
  /** Seconds accumulated by `every` timers. */
  accum: Record<string, number>
}

/**
 * Authoritative serializable runtime state (also stored as descriptor.state).
 * `definition` is shared by reference between snapshots and must be treated as immutable.
 */
export interface DeclarativeState {
  definitionId: string
  definition: DeclarativeObjectDefinition
  currentState: string
  variables: Record<string, Value>
  parameters: Record<string, Value>
  running: boolean
  time: number
  elapsedInState: number
  history: HistoryEntry[]
  timers: TimerState
}
