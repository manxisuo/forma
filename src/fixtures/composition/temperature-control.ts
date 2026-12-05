import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { FAN_DEFINITION } from "@/fixtures/declarative/fan"
import { TEMPERATURE_SENSOR_DEFINITION } from "@/fixtures/declarative/temperature-sensor"
import { THERMOSTAT_DEFINITION } from "@/fixtures/declarative/thermostat"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/**
 * Hand-authored temperature-control composition (Acceptance A reference).
 * Data: sensor.temperature → thermostat.temperature
 * Control: thermostat phase → fan force-state (+ optional running gate unused)
 */
export const TEMPERATURE_CONTROL_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "temperature-control",
  metadata: {
    name: "温度控制系统",
    description:
      "温度传感器 → 温控器 → 风扇。温度超过 30℃ 开启风扇，低于 26℃ 关闭（滞回）。",
  },
  children: [
    {
      childId: "sensor",
      label: "温度传感器",
      definition: cloneDefinition(TEMPERATURE_SENSOR_DEFINITION),
      ports: [
        {
          id: "temperature",
          name: "温度",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "parameter", key: "temperature" },
        },
      ],
      layout: { x: 24, y: 24 },
    },
    {
      childId: "thermostat",
      label: "温控器",
      definition: (() => {
        const def = cloneDefinition(THERMOSTAT_DEFINITION)
        def.initial = { ...def.initial, running: true }
        return def
      })(),
      ports: [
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
      layout: { x: 260, y: 24 },
    },
    {
      childId: "fan",
      label: "风扇",
      definition: (() => {
        const def = cloneDefinition(FAN_DEFINITION)
        def.initial = { ...def.initial, running: true }
        return def
      })(),
      ports: [
        {
          id: "power",
          name: "强制状态",
          direction: "input",
          dataType: "string",
          kind: "control",
          bind: { kind: "force-state" },
        },
        {
          id: "phase",
          name: "当前状态",
          direction: "output",
          dataType: "string",
          kind: "data",
          bind: { kind: "currentState" },
        },
      ],
      layout: { x: 500, y: 24 },
    },
  ],
  connections: [
    {
      id: "sensor-to-thermostat",
      type: "data",
      from: { childId: "sensor", portId: "temperature" },
      to: { childId: "thermostat", portId: "temperature" },
    },
    {
      id: "thermostat-to-fan",
      type: "control",
      from: { childId: "thermostat", portId: "command" },
      to: { childId: "fan", portId: "power" },
      rules: [
        { when: { equals: "on" }, then: { kind: "force-state", state: "on" } },
        { when: { equals: "off" }, then: { kind: "force-state", state: "off" } },
      ],
    },
  ],
}
