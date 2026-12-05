import type {
  ConnectionType,
  ObjectConnection,
  ObjectPort,
  PortDataType,
  PortDirection,
  PortKind,
} from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"

/** Intermediate plan produced by the Composition Planner (not a runtime definition). */
export interface CompositionPlan {
  planId: string
  name: string
  description: string
  objects: PlannedObject[]
  connections: PlannedConnection[]
  assumptions: string[]
  warnings: string[]
  unsupported: string[]
}

export type PlannedObjectSource = "reuse" | "generate"

export interface PlannedObject {
  plannedId: string
  name: string
  description: string
  /** Logical type / role label (e.g. temperature-sensor). Not a Forma objectType enum. */
  objectType: string
  source: PlannedObjectSource
  /** Catalog template id or library definitionId when source=reuse. */
  reuseRef?: string
  /**
   * When source=generate:
   * - `request`: NL brief passed to ObjectGenerationService
   * - `definition`: optional embedded definition (Mock / repair); validated locally
   */
  generationSpec?: {
    request?: string
    definition?: DeclarativeObjectDefinition
  }
  /**
   * Optional scalar overrides applied after reuse/generate onto matching parameter
   * defaults (and initial.parameters). Keys must exist on the materialized definition.
   */
  parameterOverrides?: Record<string, string | number | boolean>
  ports: PlannedPort[]
  requiredCapabilities: string[]
}

export interface PlannedPort {
  id: string
  name: string
  direction: PortDirection
  dataType: PortDataType
  kind?: PortKind
  /** Must match ObjectPort.bind after materialization. */
  bind: ObjectPort["bind"]
}

export interface PlannedConnection {
  plannedId: string
  type: ConnectionType
  sourceObjectId: string
  sourcePort: string
  targetObjectId: string
  targetPort: string
  description?: string
  /** Required when type=control; same shape as ObjectConnection.rules. */
  rules?: ObjectConnection["rules"]
  eventMap?: ObjectConnection["eventMap"]
}

/** Result of turning PlannedObjects into validated definitions + ports. */
export interface MaterializedObject {
  plannedId: string
  childId: string
  label: string
  source: PlannedObjectSource
  reuseRef?: string
  definition: DeclarativeObjectDefinition
  ports: ObjectPort[]
  layout?: { x: number; y: number }
}
