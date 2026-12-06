import { COMPOSITION_LIMITS } from "@/core/composition/limits"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { FAN_DEFINITION } from "@/fixtures/declarative/fan"
import { HUMIDIFIER_DEFINITION } from "@/fixtures/declarative/humidifier"
import { HUMIDITY_CONTROLLER_DEFINITION } from "@/fixtures/declarative/humidity-controller"
import { HUMIDITY_SENSOR_DEFINITION } from "@/fixtures/declarative/humidity-sensor"
import { IRRIGATION_DEFINITION } from "@/fixtures/declarative/irrigation"
import { IRRIGATION_CONTROLLER_DEFINITION } from "@/fixtures/declarative/irrigation-controller"
import { NUMBER_DISPLAY_DEFINITION } from "@/fixtures/declarative/number-display"
import { SIGNAL_VEHICLE_DEFINITION } from "@/fixtures/declarative/signal-vehicle"
import { SPRING_OSCILLATOR_LITE_DEFINITION } from "@/fixtures/declarative/spring-oscillator-lite"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { THERMOSTAT_DEFINITION } from "@/fixtures/declarative/thermostat"
import { HUMIDITY_CONTROL_COMPOSITION } from "@/fixtures/composition/humidity-control"
import { IRRIGATION_CONTROL_COMPOSITION } from "@/fixtures/composition/irrigation-control"
import {
  pedestrianForComposite,
  vehicleForComposite,
  VEHICLE_PEDESTRIAN_COMPOSITION,
} from "@/fixtures/composition/vehicle-pedestrian"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { extractCapabilityFromDefinition, tryExtractCapability } from "./extract"
import { stripInstanceSuffix } from "./ports"
import type { CapabilitySource, ObjectCapability } from "./types"
import { validateCapabilityCatalog, type CatalogValidationReport } from "./validate"

/** Structural bridge to Planner/materialize catalog (avoids circular imports). */
export interface BridgedCatalogTemplate {
  id: string
  name: string
  description: string
  category?: string
  definition: DeclarativeObjectDefinition
  suggestedPorts?: Array<{
    id: string
    name: string
    direction: "input" | "output"
    dataType: "number" | "string" | "boolean" | "event"
    kind?: "data" | "event" | "control"
    bind: { kind: string; key?: string; event?: string }
  }>
}

export interface BridgedCompositionCatalog {
  connectionTypes: readonly string[]
  limits: typeof COMPOSITION_LIMITS
  templates: BridgedCatalogTemplate[]
  exampleCompositions: Array<{ id: string; name: string; description: string }>
}

export interface CatalogEntry {
  capability: ObjectCapability
  /** Snapshot taken at register/update time from the Definition source. */
  definition: DeclarativeObjectDefinition
}

export interface RegisterOptions {
  source?: CapabilitySource
  libraryRecordId?: string
  definitionVersion?: string
  /** When true, do not overwrite an existing fixture/builtin entry with a library clone. */
  preferExisting?: boolean
}

export interface CapabilityCatalogSnapshot {
  entryCount: number
  definitionIds: string[]
  lastUpdatedAt: number | null
  sources: Record<CapabilitySource, number>
}

const FIXTURE_DEFINITIONS: DeclarativeObjectDefinition[] = [
  TEMPERATURE_SENSOR_DEFINITION,
  THERMOSTAT_DEFINITION,
  FAN_DEFINITION,
  HUMIDITY_SENSOR_DEFINITION,
  HUMIDITY_CONTROLLER_DEFINITION,
  HUMIDIFIER_DEFINITION,
  IRRIGATION_CONTROLLER_DEFINITION,
  IRRIGATION_DEFINITION,
  vehicleForComposite(),
  pedestrianForComposite(),
  NUMBER_DISPLAY_DEFINITION,
  SPRING_OSCILLATOR_LITE_DEFINITION,
  SIGNAL_VEHICLE_DEFINITION,
]

const EXAMPLE_COMPOSITIONS = [
  {
    id: TEMPERATURE_CONTROL_COMPOSITION.compositionId,
    name: TEMPERATURE_CONTROL_COMPOSITION.metadata.name,
    description: TEMPERATURE_CONTROL_COMPOSITION.metadata.description ?? "",
  },
  {
    id: HUMIDITY_CONTROL_COMPOSITION.compositionId,
    name: HUMIDITY_CONTROL_COMPOSITION.metadata.name,
    description: HUMIDITY_CONTROL_COMPOSITION.metadata.description ?? "",
  },
  {
    id: IRRIGATION_CONTROL_COMPOSITION.compositionId,
    name: IRRIGATION_CONTROL_COMPOSITION.metadata.name,
    description: IRRIGATION_CONTROL_COMPOSITION.metadata.description ?? "",
  },
  {
    id: VEHICLE_PEDESTRIAN_COMPOSITION.compositionId,
    name: VEHICLE_PEDESTRIAN_COMPOSITION.metadata.name,
    description: VEHICLE_PEDESTRIAN_COMPOSITION.metadata.description ?? "",
  },
]

/**
 * Derived capability index. Definitions are the sole source of truth;
 * this catalog can be deleted and rebuilt from fixtures + library sources.
 */
export class ObjectCapabilityCatalog {
  private readonly entries = new Map<string, CatalogEntry>()
  private readonly seedDefinitions: DeclarativeObjectDefinition[]
  private libraryDefinitions: DeclarativeObjectDefinition[] = []
  private lastUpdatedAt: number | null = null

  constructor(seedDefinitions: DeclarativeObjectDefinition[] = FIXTURE_DEFINITIONS) {
    this.seedDefinitions = seedDefinitions.map((d) => structuredClone(d))
  }

  /** Discover fixtures (and currently known library defs), re-extracting capabilities. */
  discover(): void {
    this.rebuild()
  }

  register(definition: DeclarativeObjectDefinition, options: RegisterOptions = {}): ObjectCapability {
    const extracted = tryExtractCapability(definition, {
      source: options.source ?? "declarative",
      libraryRecordId: options.libraryRecordId,
      definitionVersion: options.definitionVersion,
    })
    if (!extracted.ok) {
      throw new Error(`Cannot register capability: ${extracted.error}`)
    }

    const existing = this.entries.get(definition.definitionId)
    if (existing && options.preferExisting) {
      return existing.capability
    }
    // Prefer fixture/builtin over library clones with the same definitionId.
    if (
      existing &&
      existing.capability.source !== "library" &&
      options.source === "library"
    ) {
      return existing.capability
    }

    const capability = extracted.capability
    if (existing) {
      capability.metadata.createdAt = existing.capability.metadata.createdAt
    }
    this.entries.set(definition.definitionId, {
      capability,
      definition: structuredClone(definition),
    })
    this.lastUpdatedAt = Date.now()
    return capability
  }

  update(definitionId: string, definition?: DeclarativeObjectDefinition): void {
    const next = definition ?? this.entries.get(definitionId)?.definition
    if (!next) return
    const previous = this.entries.get(definitionId)
    this.register(
      { ...next, definitionId },
      {
        source: previous?.capability.source ?? "declarative",
        libraryRecordId: previous?.capability.metadata.libraryRecordId,
        definitionVersion: previous?.capability.definitionVersion,
      },
    )
  }

  unregister(definitionId: string): boolean {
    const removed = this.entries.delete(definitionId)
    if (removed) this.lastUpdatedAt = Date.now()
    return removed
  }

  get(definitionId: string): ObjectCapability | undefined {
    return this.entries.get(definitionId)?.capability
  }

  getDefinition(definitionId: string): DeclarativeObjectDefinition | undefined {
    const entry = this.entries.get(definitionId)
    return entry ? structuredClone(entry.definition) : undefined
  }

  getEntry(definitionId: string): CatalogEntry | undefined {
    const entry = this.entries.get(definitionId)
    if (!entry) return undefined
    return {
      capability: entry.capability,
      definition: structuredClone(entry.definition),
    }
  }

  list(): ObjectCapability[] {
    return [...this.entries.values()].map((entry) => entry.capability)
  }

  listEntries(): CatalogEntry[] {
    return [...this.entries.values()].map((entry) => ({
      capability: entry.capability,
      definition: structuredClone(entry.definition),
    }))
  }

  /** Replace library sources and rebuild (fixtures always reloaded). */
  setLibraryDefinitions(definitions: DeclarativeObjectDefinition[]): void {
    this.libraryDefinitions = definitions.map((d) => structuredClone(d))
  }

  rebuild(): void {
    this.entries.clear()
    for (const definition of this.seedDefinitions) {
      this.register(definition, { source: "builtin" })
    }
    for (const definition of this.libraryDefinitions) {
      // Skip materialized instance clones that collide with fixture ids after suffix strip
      // when the exact id already exists; still allow unique custom definitionIds.
      const existing = this.entries.get(definition.definitionId)
      if (existing) continue
      const base = stripInstanceSuffix(definition.definitionId)
      if (base !== definition.definitionId && this.entries.has(base)) {
        // Likely a composition-materialized clone of a fixture — do not duplicate.
        continue
      }
      this.register(definition, { source: "library", preferExisting: true })
    }
    this.lastUpdatedAt = Date.now()
  }

  validate(): CatalogValidationReport {
    return validateCapabilityCatalog(this)
  }

  snapshot(): CapabilityCatalogSnapshot {
    const sources: Record<CapabilitySource, number> = {
      builtin: 0,
      declarative: 0,
      library: 0,
    }
    for (const entry of this.entries.values()) {
      sources[entry.capability.source] += 1
    }
    return {
      entryCount: this.entries.size,
      definitionIds: [...this.entries.keys()].sort(),
      lastUpdatedAt: this.lastUpdatedAt,
      sources,
    }
  }

  /** Bridge to the existing Planner/materialize catalog shape. */
  toCompositionCatalog(): BridgedCompositionCatalog {
    const templates: BridgedCatalogTemplate[] = this.listEntries().map((entry) => ({
      id: entry.definition.definitionId,
      name: entry.capability.name,
      description: entry.capability.description,
      category: entry.capability.metadata.category,
      definition: structuredClone(entry.definition),
      suggestedPorts: entry.capability.ports.map((port) => ({
        id: port.id,
        name: port.name,
        direction: port.direction,
        dataType: port.dataType,
        kind: port.kind,
        bind: { ...port.bind },
      })),
    }))
    return {
      connectionTypes: ["data", "event", "control"] as const,
      limits: COMPOSITION_LIMITS,
      templates,
      exampleCompositions: EXAMPLE_COMPOSITIONS.map((item) => ({ ...item })),
    }
  }
}

let sharedCatalog: ObjectCapabilityCatalog | null = null

export function getSharedCapabilityCatalog(): ObjectCapabilityCatalog {
  if (!sharedCatalog) {
    sharedCatalog = new ObjectCapabilityCatalog()
    sharedCatalog.discover()
  }
  return sharedCatalog
}

/** Test helper — reset the process-wide shared catalog. */
export function resetSharedCapabilityCatalog(): void {
  sharedCatalog = null
}

export function listFixtureDefinitions(): DeclarativeObjectDefinition[] {
  return FIXTURE_DEFINITIONS.map((d) => structuredClone(d))
}

export function createCapabilityCatalog(
  extraDefinitions: DeclarativeObjectDefinition[] = [],
  libraryDefinitions: DeclarativeObjectDefinition[] = [],
): ObjectCapabilityCatalog {
  const catalog = new ObjectCapabilityCatalog([...FIXTURE_DEFINITIONS, ...extraDefinitions])
  catalog.setLibraryDefinitions(libraryDefinitions)
  catalog.discover()
  return catalog
}

/** Convenience: extract without registering. */
export function capabilityOf(definition: DeclarativeObjectDefinition): ObjectCapability {
  return extractCapabilityFromDefinition(definition)
}
