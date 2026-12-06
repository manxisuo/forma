import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { extractPorts, stripInstanceSuffix } from "./ports"
import type {
  CapabilityFeature,
  CapabilityParameter,
  CapabilitySource,
  ObjectCapability,
} from "./types"

export interface ExtractOptions {
  source?: CapabilitySource
  libraryRecordId?: string
  definitionVersion?: string
  now?: number
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
}

function extractFeatures(definition: DeclarativeObjectDefinition): CapabilityFeature[] {
  const features: CapabilityFeature[] = []
  const seen = new Set<string>()
  const add = (id: string, name: string, description: string) => {
    if (seen.has(id)) return
    seen.add(id)
    features.push({ id, name, description })
  }

  const category = definition.metadata.category
  if (category === "sensor") {
    add("sense", "Sense", "Reads or exposes environmental/measurement values")
  } else if (category === "actuator" || category === "device") {
    add("actuate", "Actuate", "Can be driven by control inputs")
  } else if (category === "controller") {
    add("control-logic", "Control Logic", "Applies thresholds or rules to produce commands")
  }

  for (const param of definition.parameters) {
    const unit = param.unit ? ` (${param.unit})` : ""
    if (/temp|温度/i.test(param.key) || /temp|温度/i.test(param.label ?? "")) {
      add("measure-temperature", "Measure Temperature", `Exposes temperature${unit}`)
    }
    if (/humid|湿度/i.test(param.key) || /humid|湿度/i.test(param.label ?? "")) {
      add("measure-humidity", "Measure Humidity", `Exposes humidity${unit}`)
    }
    add(
      `param-${param.key}`,
      param.label ?? param.key,
      `Parameter ${param.key}${unit}`,
    )
  }

  for (const variable of definition.variables) {
    if (/temp|温度/i.test(variable.key)) {
      add("accept-temperature", "Accept Temperature", "Accepts temperature as a variable input")
    }
    if (/humid|湿度/i.test(variable.key)) {
      add("accept-humidity", "Accept Humidity", "Accepts humidity as a variable input")
    }
  }

  for (const state of definition.states) {
    add(`state-${state.id}`, state.label, `State: ${state.id}`)
  }

  for (const behavior of definition.behaviors) {
    if (behavior.event.startsWith("$")) continue
    add(`behavior-${behavior.id}`, behavior.label, `Behavior on ${behavior.event}`)
  }

  const name = `${definition.metadata.name} ${definition.metadata.description}`
  if (/温控|thermostat|滞回/i.test(name)) {
    add("thermostat-control", "Thermostat Control", "Hysteresis / threshold temperature control")
  }
  if (/风扇|fan/i.test(name)) {
    add("control-fan", "Control Fan", "Fan power / forced state control")
  }
  if (/加湿|humidifier/i.test(name)) {
    add("control-humidifier", "Control Humidifier", "Humidifier power control")
  }
  if (/灌溉|irrigation|浇水/i.test(name)) {
    add("control-irrigation", "Control Irrigation", "Irrigation / watering control")
  }
  if (/显示|display/i.test(name)) {
    add("display-value", "Display Value", "Displays a numeric or status value")
  }
  if (/交通|车灯|traffic/i.test(name)) {
    add("traffic-signal", "Traffic Signal", "Vehicle traffic light phases")
  }
  if (/行人|pedestrian/i.test(name)) {
    add("pedestrian-signal", "Pedestrian Signal", "Pedestrian light with hold/gate")
  }

  if (features.length === 0) {
    add(
      slug(definition.metadata.name) || "generic",
      definition.metadata.name,
      definition.metadata.description || "Declarative object",
    )
  }

  return features
}

function extractParameters(definition: DeclarativeObjectDefinition): CapabilityParameter[] {
  return definition.parameters.map((param) => ({
    key: param.key,
    type: param.type,
    label: param.label,
    unit: param.unit,
    min: param.min,
    max: param.max,
    writable: param.writable,
    default: param.default,
  }))
}

function extractTags(definition: DeclarativeObjectDefinition, features: CapabilityFeature[]): string[] {
  const tags = new Set<string>()
  if (definition.metadata.category) tags.add(definition.metadata.category)
  tags.add(stripInstanceSuffix(definition.definitionId))
  for (const param of definition.parameters) {
    tags.add(param.key)
    if (param.unit) tags.add(param.unit)
  }
  for (const variable of definition.variables) tags.add(variable.key)
  for (const state of definition.states) tags.add(state.id)
  for (const feature of features) tags.add(feature.id)
  const blob = `${definition.metadata.name} ${definition.metadata.description}`.toLowerCase()
  for (const token of [
    "temperature",
    "humidity",
    "fan",
    "thermostat",
    "sensor",
    "irrigation",
    "greenhouse",
    "traffic",
    "pedestrian",
    "display",
    "温度",
    "湿度",
    "风扇",
    "温控",
    "传感器",
    "灌溉",
    "温室",
  ]) {
    if (blob.includes(token)) tags.add(token)
  }
  return [...tags]
}

function extractLimitations(definition: DeclarativeObjectDefinition): string[] {
  const limitations: string[] = []
  if (definition.states.length <= 1 && definition.transitions.length === 0) {
    limitations.push("Single-state object; limited control surface")
  }
  if (definition.parameters.every((p) => p.writable !== true) && definition.variables.length === 0) {
    limitations.push("No writable parameters or variables for data input")
  }
  if (!definition.events.length && !definition.timers?.length) {
    limitations.push("No custom events or timers")
  }
  const units = definition.parameters.map((p) => p.unit).filter(Boolean)
  if (units.includes("℃") || units.includes("C")) {
    limitations.push("Temperature unit: Celsius")
  }
  if (units.includes("℉") || units.includes("F")) {
    limitations.push("Temperature unit: Fahrenheit")
  }
  return limitations
}

/**
 * Deterministically extract ObjectCapability from a DeclarativeObjectDefinition.
 * Ports / parameters / structure come only from the Definition (plus validated profiles).
 */
export function extractCapabilityFromDefinition(
  definition: DeclarativeObjectDefinition,
  options: ExtractOptions = {},
): ObjectCapability {
  const now = options.now ?? Date.now()
  const features = extractFeatures(definition)
  const ports = extractPorts(definition)
  const parameters = extractParameters(definition)
  const tags = extractTags(definition, features)
  const limitations = extractLimitations(definition)
  const source = options.source ?? "declarative"

  return {
    id: `cap:${definition.definitionId}`,
    definitionId: definition.definitionId,
    definitionVersion: options.definitionVersion,
    name: definition.metadata.name,
    description: definition.metadata.description,
    objectType: stripInstanceSuffix(definition.definitionId),
    source,
    capabilities: features,
    ports,
    parameters,
    tags,
    limitations,
    metadata: {
      createdAt: now,
      updatedAt: now,
      category: definition.metadata.category,
      libraryRecordId: options.libraryRecordId,
    },
  }
}

export type ExtractResult =
  | { ok: true; capability: ObjectCapability }
  | { ok: false; error: string }

/** Safe wrapper: rejects empty / malformed definitions without throwing. */
export function tryExtractCapability(
  definition: DeclarativeObjectDefinition | null | undefined,
  options: ExtractOptions = {},
): ExtractResult {
  if (!definition || typeof definition !== "object") {
    return { ok: false, error: "definition is missing" }
  }
  if (definition.schemaVersion !== 1) {
    return { ok: false, error: `unsupported schemaVersion ${String(definition.schemaVersion)}` }
  }
  if (!definition.definitionId || !definition.metadata?.name) {
    return { ok: false, error: "definitionId and metadata.name are required" }
  }
  return { ok: true, capability: extractCapabilityFromDefinition(definition, options) }
}
