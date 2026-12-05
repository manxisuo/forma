/**
 * Hard resource limits for declarative object definitions. Enforced by the
 * validator and (where it matters at runtime) by the interpreter. The LLM
 * catalog text is generated from this object, never hardcoded elsewhere.
 */
export const LIMITS = {
  maxStates: 20,
  maxParameters: 20,
  maxVariables: 30,
  maxTransitions: 60,
  maxEvents: 40,
  maxComputed: 30,
  maxTimers: 8,
  maxBehaviors: 20,
  maxActionsPerTransition: 10,
  maxAstNodes: 200,
  maxAstDepth: 12,
  maxSvgNodes: 80,
  maxSvgDepth: 8,
  maxSvgAttrsPerNode: 24,
  maxStringLength: 200,
  maxIdentifierLength: 40,
  maxDefinitionBytes: 100_000,
  /** Transition history kept per runtime. */
  maxHistory: 50,
  /** Nested emit chain depth after a committed transition. */
  maxEmitDepth: 8,
  /** Total events processed from emit actions for one external dispatch. */
  maxEmitEvents: 32,
  /** Loop iterations allowed inside one tick() before it is aborted as a timer storm. */
  maxTickIterations: 200,
} as const

/** Events handled by the runtime itself; usable by behaviors and SVG click handlers. */
export const SYSTEM_EVENTS = ["$pause", "$resume", "$reset"] as const
export type SystemEventId = (typeof SYSTEM_EVENTS)[number]

/** Keys the runtime injects into the expression environment / property projection. */
export const RESERVED_KEYS = ["currentState", "running", "elapsedInState", "stateLabel"] as const

/** Names that must never be used as keys (prototype pollution guard). */
export const FORBIDDEN_KEYS = ["__proto__", "constructor", "prototype"] as const

export const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
export const DEFINITION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/
