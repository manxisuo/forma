import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { COMPOSITION_LIMITS } from "@/core/composition/limits"
import {
  createCapabilityCatalog,
  formatRetrievalForPrompt,
  retrieveCapabilities,
  type ObjectCapabilityCatalog,
} from "./capability"
import type { PlannedObject } from "./types"

export interface CatalogTemplate {
  id: string
  name: string
  description: string
  category?: string
  definition: DeclarativeObjectDefinition
  /** Suggested ports when reusing this template in a composition. */
  suggestedPorts?: Array<{
    id: string
    name: string
    direction: "input" | "output"
    dataType: "number" | "string" | "boolean" | "event"
    kind?: "data" | "event" | "control"
    bind: { kind: string; key?: string; event?: string }
  }>
}

export interface CompositionCapabilityCatalog {
  connectionTypes: readonly string[]
  limits: typeof COMPOSITION_LIMITS
  templates: CatalogTemplate[]
  /** Known valid composition examples (ids + summary only). */
  exampleCompositions: Array<{ id: string; name: string; description: string }>
  /** Optional retrieval hints attached for the current planner request. */
  retrievalHints?: string
}

export interface BuildCatalogOptions {
  extraDefinitions?: DeclarativeObjectDefinition[]
  /** User library declarative definitions (Definition is source of truth). */
  libraryDefinitions?: DeclarativeObjectDefinition[]
  /** When set, attach Top-K retrieval hints for the planner prompt. */
  userRequest?: string
  capabilityCatalog?: ObjectCapabilityCatalog
}

/**
 * Build composition catalog from the generalized Capability Catalog.
 * Fixtures are always discovered; library definitions are optional extras.
 */
export function buildCompositionCapabilityCatalog(
  extraDefinitions: DeclarativeObjectDefinition[] | BuildCatalogOptions = [],
): CompositionCapabilityCatalog {
  const options: BuildCatalogOptions = Array.isArray(extraDefinitions)
    ? { extraDefinitions }
    : extraDefinitions

  const capabilityCatalog =
    options.capabilityCatalog ??
    createCapabilityCatalog(options.extraDefinitions ?? [], options.libraryDefinitions ?? [])

  const bridged = capabilityCatalog.toCompositionCatalog()
  const catalog: CompositionCapabilityCatalog = {
    connectionTypes: bridged.connectionTypes,
    limits: bridged.limits,
    templates: bridged.templates,
    exampleCompositions: bridged.exampleCompositions,
  }

  if (options.userRequest?.trim()) {
    const hits = retrieveCapabilities(capabilityCatalog, {
      text: options.userRequest,
      topK: 5,
    })
    catalog.retrievalHints = formatRetrievalForPrompt(hits)
  }

  return catalog
}

export function findCatalogTemplate(
  catalog: CompositionCapabilityCatalog,
  reuseRef: string,
): CatalogTemplate | undefined {
  return catalog.templates.find((t) => t.id === reuseRef)
}

/** Match a planned object to a catalog template even when the planner said source=generate. */
export function findMatchingCatalogTemplate(
  catalog: CompositionCapabilityCatalog,
  planned: PlannedObject,
): CatalogTemplate | undefined {
  const keys = [planned.reuseRef, planned.objectType, planned.plannedId]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .map((value) => value.toLowerCase().replace(/_/g, "-"))

  for (const key of keys) {
    const exact = catalog.templates.find((template) => template.id === key)
    if (exact) return exact
  }
  for (const key of keys) {
    // Prefer the longest id match so irrigation-controller does not collapse to irrigation.
    const soft = catalog.templates
      .filter((template) => key.includes(template.id) || template.id.includes(key))
      .sort((a, b) => b.id.length - a.id.length)[0]
    if (soft) return soft
  }

  const label = `${planned.name} ${planned.objectType} ${planned.plannedId}`
  if (/湿度传感器|humidity[\s_-]*sensor/i.test(label)) {
    return findCatalogTemplate(catalog, "humidity-sensor")
  }
  if (/灌溉控制|irrigation[\s_-]*control/i.test(label)) {
    return findCatalogTemplate(catalog, "irrigation-controller")
  }
  if (/灌溉|irrigation/i.test(label)) {
    return findCatalogTemplate(catalog, "irrigation")
  }
  if (/湿度控制|humidity[\s_-]*control/i.test(label)) {
    return findCatalogTemplate(catalog, "humidity-controller")
  }
  if (/加湿|humidifier/i.test(label)) {
    return findCatalogTemplate(catalog, "humidifier")
  }
  if (/温度传感器|temperature[\s_-]*sensor/i.test(label)) {
    return findCatalogTemplate(catalog, "temperature-sensor")
  }
  if (/温控|thermostat/i.test(label)) {
    return findCatalogTemplate(catalog, "thermostat")
  }
  if (/风扇|fan/i.test(label)) {
    return findCatalogTemplate(catalog, "fan")
  }
  return undefined
}

/** Compact text for Planner prompts (no full SVG / transition dumps). */
export function formatCatalogForPrompt(catalog: CompositionCapabilityCatalog): string {
  const lines: string[] = [
    `Connection types: ${catalog.connectionTypes.join(", ")}`,
    `Limits: maxChildren=${catalog.limits.maxChildren}, maxConnections=${catalog.limits.maxConnections}, maxPortsPerChild=${catalog.limits.maxPortsPerChild}`,
    "",
  ]

  if (catalog.retrievalHints) {
    lines.push(catalog.retrievalHints, "")
  }

  lines.push("Reusable declarative templates (prefer reuseRef = template id):")
  for (const template of catalog.templates) {
    const ports =
      template.suggestedPorts
        ?.map(
          (p) =>
            `${p.id}:${p.direction}/${p.dataType}/${p.kind ?? "data"} bind=${p.bind.kind}${p.bind.key ? `:${p.bind.key}` : ""}`,
        )
        .join("; ") ?? "(define ports that bind to real parameters/variables/states)"
    lines.push(
      `- id=${template.id} | ${template.name} | ${template.description} | ports: ${ports}`,
    )
  }
  lines.push("", "Known example compositions (structure reference only):")
  for (const example of catalog.exampleCompositions) {
    lines.push(`- ${example.id}: ${example.name} — ${example.description}`)
  }
  return lines.join("\n")
}
