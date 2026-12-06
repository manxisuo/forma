import { describe, expect, it } from "vitest"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { createCapabilityCatalog, ObjectCapabilityCatalog } from "./catalog"

function ambientThermometer(): DeclarativeObjectDefinition {
  const definition = structuredClone(TEMPERATURE_SENSOR_DEFINITION)
  definition.definitionId = "ambient-thermometer"
  definition.metadata = {
    name: "Ambient Thermometer",
    description: "Measures ambient air temperature in Celsius",
    category: "sensor",
  }
  return definition
}

describe("ObjectCapabilityCatalog", () => {
  it("discovers fixture definitions automatically", () => {
    const catalog = createCapabilityCatalog()
    expect(catalog.get("temperature-sensor")).toBeTruthy()
    expect(catalog.get("thermostat")).toBeTruthy()
    expect(catalog.get("irrigation-controller")).toBeTruthy()
    const report = catalog.validate()
    expect(report.ok).toBe(true)
  })

  it("registers library definitions and keeps fixture priority", () => {
    const catalog = createCapabilityCatalog()
    const custom = ambientThermometer()
    catalog.register(custom, { source: "library", libraryRecordId: "obj-1" })
    expect(catalog.get("ambient-thermometer")?.source).toBe("library")

    const clone = structuredClone(TEMPERATURE_SENSOR_DEFINITION)
    catalog.register(clone, { source: "library", libraryRecordId: "obj-2" })
    expect(catalog.get("temperature-sensor")?.source).toBe("builtin")
  })

  it("updates ports when Definition changes", () => {
    const catalog = new ObjectCapabilityCatalog([])
    const definition = ambientThermometer()
    catalog.register(definition, { source: "declarative" })
    expect(catalog.get("ambient-thermometer")?.ports.some((p) => p.id === "temperature")).toBe(
      true,
    )

    definition.parameters = [
      {
        key: "humidity",
        type: "number",
        label: "湿度",
        default: 40,
        unit: "%",
        writable: true,
      },
    ]
    catalog.update("ambient-thermometer", definition)
    const updated = catalog.get("ambient-thermometer")
    expect(updated?.ports.some((p) => p.bind.key === "humidity")).toBe(true)
    expect(updated?.ports.some((p) => p.bind.key === "temperature")).toBe(false)
    expect(updated?.parameters.map((p) => p.key)).toEqual(["humidity"])
  })

  it("unregisters deleted definitions", () => {
    const catalog = createCapabilityCatalog()
    catalog.register(ambientThermometer(), { source: "library" })
    expect(catalog.unregister("ambient-thermometer")).toBe(true)
    expect(catalog.get("ambient-thermometer")).toBeUndefined()
  })

  it("rebuild matches incremental state for fixtures + library", () => {
    const library = [ambientThermometer()]
    const catalog = createCapabilityCatalog([], library)
    const before = catalog.snapshot().definitionIds
    catalog.rebuild()
    expect(catalog.snapshot().definitionIds).toEqual(before)
    expect(catalog.validate().ok).toBe(true)
  })

  it("skips materialized fixture clones with suffix ids", () => {
    const catalog = createCapabilityCatalog()
    const clone = structuredClone(TEMPERATURE_SENSOR_DEFINITION)
    clone.definitionId = "temperature-sensor-ab12cd"
    catalog.setLibraryDefinitions([clone])
    catalog.rebuild()
    expect(catalog.get("temperature-sensor-ab12cd")).toBeUndefined()
    expect(catalog.get("temperature-sensor")).toBeTruthy()
  })

  it("bridges to CompositionCapabilityCatalog with suggested ports", () => {
    const catalog = createCapabilityCatalog()
    const bridged = catalog.toCompositionCatalog()
    const sensor = bridged.templates.find((t) => t.id === "temperature-sensor")
    expect(sensor?.suggestedPorts?.[0]?.bind).toEqual({
      kind: "parameter",
      key: "temperature",
    })
    expect(bridged.exampleCompositions.length).toBeGreaterThan(0)
  })
})
