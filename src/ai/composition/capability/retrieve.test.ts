import { describe, expect, it } from "vitest"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { NUMBER_DISPLAY_DEFINITION } from "@/fixtures/declarative/number-display"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { createCapabilityCatalog, ObjectCapabilityCatalog } from "./catalog"
import { retrieveCapabilities } from "./retrieve"
import { resolveReuse } from "./reuse"

function ambientThermometer(): DeclarativeObjectDefinition {
  const definition = structuredClone(TEMPERATURE_SENSOR_DEFINITION)
  definition.definitionId = "ambient-thermometer"
  definition.metadata = {
    name: "Ambient Thermometer",
    description: "Measures ambient air temperature",
    category: "sensor",
  }
  return definition
}

function temperatureDisplay(): DeclarativeObjectDefinition {
  const definition = structuredClone(NUMBER_DISPLAY_DEFINITION)
  definition.definitionId = "temperature-display"
  definition.metadata = {
    name: "Temperature Display",
    description: "Displays a temperature reading",
    category: "display",
  }
  return definition
}

describe("CapabilityRetriever", () => {
  it("matches by name / description / semantic synonyms", () => {
    const catalog = createCapabilityCatalog([], [ambientThermometer()])
    const hits = retrieveCapabilities(catalog, {
      text: "创建一个可以测量环境温度的空气温度监测对象",
      topK: 5,
    })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.some((h) => h.capability.definitionId === "ambient-thermometer")).toBe(true)
    expect(hits.some((h) => h.capability.definitionId === "temperature-sensor")).toBe(true)
  })

  it("filters hard port constraints", () => {
    const catalog = createCapabilityCatalog()
    const hits = retrieveCapabilities(catalog, {
      text: "temperature",
      requiredPorts: [{ direction: "output", kind: "data", dataType: "number" }],
      topK: 10,
    })
    expect(hits.length).toBeGreaterThan(0)
    for (const hit of hits) {
      expect(
        hit.capability.ports.some(
          (p) => p.direction === "output" && p.kind === "data" && p.dataType === "number",
        ),
      ).toBe(true)
    }
  })

  it("marks display-only temperature objects incompatible for measure queries", () => {
    const catalog = createCapabilityCatalog([], [temperatureDisplay()])
    const hits = retrieveCapabilities(catalog, {
      text: "创建一个温度传感器测量空气温度",
      topK: 10,
    })
    const display = hits.find((h) => h.capability.definitionId === "temperature-display")
    if (display) {
      expect(display.compatibility).toBe("incompatible")
    }
    expect(hits[0]?.capability.definitionId).not.toBe("temperature-display")
  })

  it("returns empty when nothing matches", () => {
    const catalog = createCapabilityCatalog()
    const hits = retrieveCapabilities(catalog, {
      text: "quantum chromodynamics lattice solver",
      topK: 5,
    })
    expect(hits.every((h) => h.score < 0.35 || h.compatibility !== "compatible")).toBe(true)
  })

  it("respects Top-K", () => {
    const catalog = createCapabilityCatalog()
    const hits = retrieveCapabilities(catalog, { text: "控制 传感器 湿度 温度", topK: 3 })
    expect(hits.length).toBeLessThanOrEqual(3)
  })
})

describe("ReuseResolution", () => {
  it("exact/compatible reuse for ambient thermometer vs air temperature monitor need", () => {
    const catalog = createCapabilityCatalog([], [ambientThermometer()])
    const resolution = resolveReuse(catalog, {
      name: "空气温度监测器",
      description: "测量空气温度并输出数值",
      objectType: "temperature-sensor",
      requiredPorts: [
        {
          id: "temperature",
          name: "温度",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "parameter", key: "temperature" },
        },
      ],
    })
    expect(resolution.shouldReuse).toBe(true)
    expect(["exact", "compatible"]).toContain(resolution.kind)
    expect(["ambient-thermometer", "temperature-sensor"]).toContain(resolution.definitionId)
  })

  it("prefers real sensors over temperature display", () => {
    const catalog = createCapabilityCatalog([], [temperatureDisplay()])
    const resolution = resolveReuse(catalog, {
      name: "温度传感器",
      description: "测量环境温度",
      objectType: "temperature-sensor",
      requiredCapabilities: ["measure-temperature"],
      requiredPorts: [
        {
          id: "temperature",
          name: "温度",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "parameter", key: "temperature" },
        },
      ],
    })
    expect(resolution.shouldReuse).toBe(true)
    expect(resolution.definitionId).not.toBe("temperature-display")
  })

  it("rejects display-only catalog when no measurement object exists", () => {
    const catalog = new ObjectCapabilityCatalog([])
    catalog.register(temperatureDisplay(), { source: "library" })
    const resolution = resolveReuse(catalog, {
      name: "温度传感器",
      description: "测量环境温度",
      objectType: "temperature-sensor",
      requiredCapabilities: ["measure-temperature"],
      requiredPorts: [
        {
          id: "temperature",
          name: "温度",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "parameter", key: "temperature" },
        },
      ],
    })
    expect(resolution.shouldReuse).toBe(false)
    expect(resolution.kind).toBe("incompatible")
  })
})
