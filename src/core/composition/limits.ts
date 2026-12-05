export const COMPOSITION_LIMITS = {
  maxChildren: 8,
  maxConnections: 16,
  maxPortsPerChild: 12,
  maxRulesPerConnection: 12,
  maxPropagationLog: 40,
  maxControlDepth: 2,
  /** Event Binding: max hops in one cascade. */
  maxEventDepth: 8,
  /** Event Binding: max dispatches in one cascade. */
  maxEventProcessed: 32,
  /** Event Binding: max connection visits in one cascade (cycle / storm guard). */
  maxEventConnectionVisits: 24,
} as const
