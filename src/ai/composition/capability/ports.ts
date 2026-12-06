import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import type { CapabilityPort } from "./types"

type PortProfile = Omit<CapabilityPort, "origin">

/**
 * Hand-authored composition port profiles for known fixtures.
 * Applied only when every bind still resolves against the live Definition.
 */
const KNOWN_PORT_PROFILES: Record<string, PortProfile[]> = {
  "temperature-sensor": [
    {
      id: "temperature",
      name: "温度",
      direction: "output",
      dataType: "number",
      kind: "data",
      description: "Ambient temperature reading",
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
  "humidity-sensor": [
    {
      id: "humidity",
      name: "湿度",
      direction: "output",
      dataType: "number",
      kind: "data",
      bind: { kind: "parameter", key: "humidity" },
    },
  ],
  "humidity-controller": [
    {
      id: "humidity",
      name: "当前湿度",
      direction: "input",
      dataType: "number",
      kind: "data",
      bind: { kind: "variable", key: "humidity" },
    },
    {
      id: "command",
      name: "加湿指令",
      direction: "output",
      dataType: "string",
      kind: "control",
      bind: { kind: "currentState" },
    },
  ],
  humidifier: [
    {
      id: "power",
      name: "强制状态",
      direction: "input",
      dataType: "string",
      kind: "control",
      bind: { kind: "force-state" },
    },
  ],
  "irrigation-controller": [
    {
      id: "humidity",
      name: "当前湿度",
      direction: "input",
      dataType: "number",
      kind: "data",
      bind: { kind: "variable", key: "humidity" },
    },
    {
      id: "command",
      name: "灌溉指令",
      direction: "output",
      dataType: "string",
      kind: "control",
      bind: { kind: "currentState" },
    },
  ],
  irrigation: [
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
      kind: "data",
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

export function bindExistsOnDefinition(
  definition: DeclarativeObjectDefinition,
  bind: { kind: string; key?: string; event?: string },
): boolean {
  switch (bind.kind) {
    case "parameter":
      return Boolean(bind.key && definition.parameters.some((p) => p.key === bind.key))
    case "variable":
      return Boolean(bind.key && definition.variables.some((v) => v.key === bind.key))
    case "computed":
      return Boolean(bind.key && definition.computed.some((c) => c.key === bind.key))
    case "currentState":
    case "force-state":
      return definition.states.length > 0
    case "running":
      return true
    case "state-changed":
      return true
    case "event":
      return Boolean(bind.event && definition.events.some((e) => e.id === bind.event))
    default:
      return false
  }
}

function profilePortsFor(definition: DeclarativeObjectDefinition): CapabilityPort[] {
  const baseId = stripInstanceSuffix(definition.definitionId)
  const profile = KNOWN_PORT_PROFILES[definition.definitionId] ?? KNOWN_PORT_PROFILES[baseId]
  if (!profile) return []
  return profile
    .filter((port) => bindExistsOnDefinition(definition, port.bind))
    .map((port) => ({ ...port, origin: "profile" as const }))
}

/** temperature-sensor-a1b2c3 → temperature-sensor */
export function stripInstanceSuffix(definitionId: string): string {
  return definitionId.replace(/-[a-z0-9]{6}$/i, "")
}

/**
 * Infer composition-facing ports from Definition surfaces.
 * Never invents binds that do not exist on the Definition.
 */
export function inferPortsFromDefinition(definition: DeclarativeObjectDefinition): CapabilityPort[] {
  const ports: CapabilityPort[] = []
  const usedIds = new Set<string>()

  const add = (port: CapabilityPort) => {
    if (usedIds.has(port.id)) return
    if (!bindExistsOnDefinition(definition, port.bind)) return
    usedIds.add(port.id)
    ports.push(port)
  }

  for (const param of definition.parameters) {
    const isSensorLike =
      /sensor|温度|湿度|测/i.test(definition.metadata.name) ||
      definition.metadata.category === "sensor"
    add({
      id: param.key,
      name: param.label ?? param.key,
      direction: isSensorLike ? "output" : param.writable === false ? "output" : "input",
      dataType: param.type,
      kind: "data",
      description: param.unit ? `${param.label ?? param.key} (${param.unit})` : undefined,
      bind: { kind: "parameter", key: param.key },
      origin: "inferred",
    })
  }

  for (const variable of definition.variables) {
    add({
      id: variable.key,
      name: variable.label ?? variable.key,
      direction: "input",
      dataType: variable.type,
      kind: "data",
      bind: { kind: "variable", key: variable.key },
      origin: "inferred",
    })
  }

  for (const computed of definition.computed) {
    add({
      id: computed.key,
      name: computed.label ?? computed.key,
      direction: "output",
      dataType: computed.type,
      kind: "data",
      bind: { kind: "computed", key: computed.key },
      origin: "inferred",
    })
  }

  for (const event of definition.events) {
    add({
      id: event.id,
      name: event.label,
      direction: "output",
      dataType: "event",
      kind: "event",
      bind: { kind: "event", event: event.id },
      origin: "inferred",
    })
  }

  if (definition.states.length > 0) {
    add({
      id: "currentState",
      name: "当前状态",
      direction: "output",
      dataType: "string",
      kind: "control",
      bind: { kind: "currentState" },
      origin: "inferred",
    })
    add({
      id: "forceState",
      name: "强制状态",
      direction: "input",
      dataType: "string",
      kind: "control",
      bind: { kind: "force-state" },
      origin: "inferred",
    })
  }

  return ports
}

/** Profile ports first (when valid); fill gaps with inferred ports. */
export function extractPorts(definition: DeclarativeObjectDefinition): CapabilityPort[] {
  const profile = profilePortsFor(definition)
  if (profile.length > 0) {
    const used = new Set(profile.map((p) => p.id))
    const inferred = inferPortsFromDefinition(definition).filter((p) => !used.has(p.id))
    // Prefer curated profile; only keep inferred ports that add new bind surfaces.
    const profileBinds = new Set(
      profile.map((p) => `${p.bind.kind}:${p.bind.key ?? p.bind.event ?? ""}`),
    )
    const extras = inferred.filter(
      (p) => !profileBinds.has(`${p.bind.kind}:${p.bind.key ?? p.bind.event ?? ""}`),
    )
    return [...profile, ...extras]
  }
  return inferPortsFromDefinition(definition)
}

export function getKnownPortProfileIds(): string[] {
  return Object.keys(KNOWN_PORT_PROFILES)
}
