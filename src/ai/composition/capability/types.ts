/**
 * Derived object-capability index for composition planning.
 * Source of truth remains DeclarativeObjectDefinition (+ validated port binds).
 */

export type CapabilitySource = "builtin" | "declarative" | "library"

export interface CapabilityFeature {
  id: string
  name: string
  description: string
}

export interface CapabilityPort {
  id: string
  name: string
  direction: "input" | "output"
  dataType: "number" | "string" | "boolean" | "event"
  kind: "data" | "event" | "control"
  description?: string
  required?: boolean
  /** Must bind to a real definition surface. */
  bind: {
    kind: string
    key?: string
    event?: string
  }
  /** How this port was obtained. */
  origin: "profile" | "inferred"
}

export interface CapabilityParameter {
  key: string
  type: "number" | "string" | "boolean"
  label?: string
  unit?: string
  min?: number
  max?: number
  writable?: boolean
  default?: string | number | boolean
}

export interface ObjectCapability {
  id: string
  definitionId: string
  definitionVersion?: string
  name: string
  description: string
  objectType: string
  source: CapabilitySource
  capabilities: CapabilityFeature[]
  ports: CapabilityPort[]
  parameters: CapabilityParameter[]
  tags: string[]
  limitations: string[]
  metadata: {
    createdAt?: number
    updatedAt?: number
    category?: string
    /** Library instance id when registered from ObjectLibraryStore. */
    libraryRecordId?: string
  }
}

export type CompatibilityLevel = "compatible" | "partial" | "incompatible"

export interface CapabilitySearchQuery {
  text: string
  /** Hard requirement: at least one matching port. */
  requiredPorts?: Array<{
    direction?: "input" | "output"
    kind?: "data" | "event" | "control"
    dataType?: "number" | "string" | "boolean" | "event"
  }>
  requiredFeatures?: string[]
  objectType?: string
  topK?: number
}

export interface CapabilitySearchResult {
  capability: ObjectCapability
  score: number
  matchReasons: string[]
  warnings: string[]
  compatibility: CompatibilityLevel
}

export type ReuseMatchKind = "exact" | "compatible" | "partial" | "incompatible"

export interface ReuseResolution {
  kind: ReuseMatchKind
  definitionId?: string
  capability?: ObjectCapability
  score: number
  reasons: string[]
  warnings: string[]
  /** Prefer reuse when exact or compatible. */
  shouldReuse: boolean
}
