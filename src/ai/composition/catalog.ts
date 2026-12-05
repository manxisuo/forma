import { COMPOSITION_LIMITS } from "@/core/composition/limits"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { FAN_DEFINITION } from "@/fixtures/declarative/fan"
import { NUMBER_DISPLAY_DEFINITION } from "@/fixtures/declarative/number-display"
import { PEDESTRIAN_LIGHT_DEFINITION } from "@/fixtures/declarative/pedestrian-light"
import { SIGNAL_VEHICLE_DEFINITION } from "@/fixtures/declarative/signal-vehicle"
import { SPRING_OSCILLATOR_LITE_DEFINITION } from "@/fixtures/declarative/spring-oscillator-lite"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { THERMOSTAT_DEFINITION } from "@/fixtures/declarative/thermostat"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"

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
}

const TEMPLATE_DEFS: DeclarativeObjectDefinition[] = [
  TEMPERATURE_SENSOR_DEFINITION,
  THERMOSTAT_DEFINITION,
  FAN_DEFINITION,
  TRAFFIC_LIGHT_DEFINITION,
  PEDESTRIAN_LIGHT_DEFINITION,
  NUMBER_DISPLAY_DEFINITION,
  SPRING_OSCILLATOR_LITE_DEFINITION,
  SIGNAL_VEHICLE_DEFINITION,
]

/** Ports commonly used when these templates appear in compositions. */
const SUGGESTED_PORTS: Record<string, CatalogTemplate["suggestedPorts"]> = {
  "temperature-sensor": [
    {
      id: "temperature",
      name: "温度",
      direction: "output",
      dataType: "number",
      kind: "data",
      bind: { kind: "parameter", key: "temperature" },
    },
  ],
  thermostat: [
    {
      id: "temperature",
      name: "当前温度",
      direction: "input",
      dataType: "number",
      kind: "data",
      bind: { kind: "variable", key: "temperature" },
    },
    {
      id: "command",
      name: "风扇指令",
      direction: "output",
      dataType: "string",
      kind: "control",
      bind: { kind: "currentState" },
    },
  ],
  fan: [
    {
      id: "power",
      name: "强制状态",
      direction: "input",
      dataType: "string",
      kind: "control",
      bind: { kind: "force-state" },
    },
  ],
  "traffic-light": [
    {
      id: "phase",
      name: "当前相位",
      direction: "output",
      dataType: "string",
      bind: { kind: "currentState" },
    },
    {
      id: "stateChanged",
      name: "相位变化",
      direction: "output",
      dataType: "event",
      kind: "event",
      bind: { kind: "state-changed" },
    },
  ],
  "pedestrian-light": [
    {
      id: "hold",
      name: "强制状态",
      direction: "input",
      dataType: "string",
      kind: "control",
      bind: { kind: "force-state" },
    },
    {
      id: "gate",
      name: "允许运行",
      direction: "input",
      dataType: "boolean",
      kind: "control",
      bind: { kind: "running" },
    },
  ],
  "number-display": [
    {
      id: "value",
      name: "显示值",
      direction: "input",
      dataType: "number",
      kind: "data",
      bind: { kind: "variable", key: "value" },
    },
  ],
}

function toTemplate(definition: DeclarativeObjectDefinition): CatalogTemplate {
  return {
    id: definition.definitionId,
    name: definition.metadata.name,
    description: definition.metadata.description,
    category: definition.metadata.category,
    definition,
    suggestedPorts: SUGGESTED_PORTS[definition.definitionId],
  }
}

/** Build catalog from registered declarative fixtures (not live instance dumps). */
export function buildCompositionCapabilityCatalog(
  extraDefinitions: DeclarativeObjectDefinition[] = [],
): CompositionCapabilityCatalog {
  const seen = new Set<string>()
  const templates: CatalogTemplate[] = []
  for (const definition of [...TEMPLATE_DEFS, ...extraDefinitions]) {
    if (seen.has(definition.definitionId)) continue
    seen.add(definition.definitionId)
    templates.push(toTemplate(structuredClone(definition)))
  }
  return {
    connectionTypes: ["data", "event", "control"] as const,
    limits: COMPOSITION_LIMITS,
    templates,
    exampleCompositions: [
      {
        id: TEMPERATURE_CONTROL_COMPOSITION.compositionId,
        name: TEMPERATURE_CONTROL_COMPOSITION.metadata.name,
        description: TEMPERATURE_CONTROL_COMPOSITION.metadata.description ?? "",
      },
      {
        id: VEHICLE_PEDESTRIAN_COMPOSITION.compositionId,
        name: VEHICLE_PEDESTRIAN_COMPOSITION.metadata.name,
        description: VEHICLE_PEDESTRIAN_COMPOSITION.metadata.description ?? "",
      },
    ],
  }
}

export function findCatalogTemplate(
  catalog: CompositionCapabilityCatalog,
  reuseRef: string,
): CatalogTemplate | undefined {
  return catalog.templates.find((t) => t.id === reuseRef)
}

/** Compact text for Planner prompts (no full SVG / transition dumps). */
export function formatCatalogForPrompt(catalog: CompositionCapabilityCatalog): string {
  const lines: string[] = [
    `Connection types: ${catalog.connectionTypes.join(", ")}`,
    `Limits: maxChildren=${catalog.limits.maxChildren}, maxConnections=${catalog.limits.maxConnections}, maxPortsPerChild=${catalog.limits.maxPortsPerChild}`,
    "",
    "Reusable declarative templates (prefer reuseRef = template id):",
  ]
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
