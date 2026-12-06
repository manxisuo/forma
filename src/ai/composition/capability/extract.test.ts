import { describe, expect, it } from "vitest"
import { NUMBER_DISPLAY_DEFINITION } from "@/fixtures/declarative/number-display"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { THERMOSTAT_DEFINITION } from "@/fixtures/declarative/thermostat"
import { extractCapabilityFromDefinition, tryExtractCapability } from "./extract"
import { bindExistsOnDefinition, extractPorts } from "./ports"

describe("CapabilityExtractor", () => {
  it("extracts builtin temperature sensor ports and parameters from Definition", () => {
    const capability = extractCapabilityFromDefinition(TEMPERATURE_SENSOR_DEFINITION, {
      source: "builtin",
    })
    expect(capability.definitionId).toBe("temperature-sensor")
    expect(capability.source).toBe("builtin")
    expect(capability.parameters.map((p) => p.key)).toContain("temperature")
    expect(capability.parameters.find((p) => p.key === "temperature")?.unit).toBe("℃")
    const temperaturePort = capability.ports.find((p) => p.id === "temperature")
    expect(temperaturePort).toMatchObject({
      direction: "output",
      kind: "data",
      bind: { kind: "parameter", key: "temperature" },
      origin: "profile",
    })
    expect(capability.capabilities.some((f) => f.id === "measure-temperature")).toBe(true)
    expect(capability.limitations.some((l) => /Celsius/i.test(l))).toBe(true)
  })

  it("extracts thermostat profile ports that bind to real variables/states", () => {
    const ports = extractPorts(THERMOSTAT_DEFINITION)
    expect(ports.map((p) => p.id)).toEqual(expect.arrayContaining(["command", "temperature"]))
    expect(ports.find((p) => p.id === "temperature")?.origin).toBe("profile")
    expect(ports.find((p) => p.id === "command")?.origin).toBe("profile")
    for (const port of ports) {
      expect(bindExistsOnDefinition(THERMOSTAT_DEFINITION, port.bind)).toBe(true)
    }
  })

  it("infers ports for definitions without curated profiles", () => {
    const custom = structuredClone(NUMBER_DISPLAY_DEFINITION)
    custom.definitionId = "custom-gauge"
    custom.metadata = {
      name: "Custom Gauge",
      description: "Shows a value",
      category: "display",
    }
    const capability = extractCapabilityFromDefinition(custom)
    expect(capability.ports.some((p) => p.bind.kind === "variable" && p.bind.key === "value")).toBe(
      true,
    )
  })

  it("rejects invalid definitions", () => {
    expect(tryExtractCapability(null).ok).toBe(false)
    expect(
      tryExtractCapability({
        ...TEMPERATURE_SENSOR_DEFINITION,
        schemaVersion: 2 as 1,
      }).ok,
    ).toBe(false)
  })

  it("drops stale profile ports when Definition no longer has the bind key", () => {
    const broken = structuredClone(TEMPERATURE_SENSOR_DEFINITION)
    broken.parameters = []
    const ports = extractPorts(broken)
    expect(ports.find((p) => p.id === "temperature")).toBeUndefined()
  })
})
