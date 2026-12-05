import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { HUMIDIFIER_DEFINITION } from "@/fixtures/declarative/humidifier"
import { HUMIDITY_CONTROLLER_DEFINITION } from "@/fixtures/declarative/humidity-controller"
import { HUMIDITY_SENSOR_DEFINITION } from "@/fixtures/declarative/humidity-sensor"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/**
 * Humidity-control composition: sensor → controller → humidifier (Data + Control).
 * Humidity below 40% starts humidifier; above 60% stops it.
 */
export const HUMIDITY_CONTROL_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "humidity-control",
  metadata: {
    name: "湿度控制系统",
    description:
      "湿度传感器 → 湿度控制器 → 加湿器。湿度低于 40% 开启加湿，高于 60% 关闭（滞回）。",
  },
  children: [
    {
      childId: "sensor",
      label: "湿度传感器",
      definition: cloneDefinition(HUMIDITY_SENSOR_DEFINITION),
      ports: [
        {
          id: "humidity",
          name: "湿度",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "parameter", key: "humidity" },
        },
      ],
      layout: { x: 24, y: 24 },
    },
    {
      childId: "controller",
      label: "湿度控制器",
      definition: (() => {
        const def = cloneDefinition(HUMIDITY_CONTROLLER_DEFINITION)
        def.initial = { ...def.initial, running: true }
        return def
      })(),
      ports: [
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
      layout: { x: 260, y: 24 },
    },
    {
      childId: "humidifier",
      label: "加湿器",
      definition: (() => {
        const def = cloneDefinition(HUMIDIFIER_DEFINITION)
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
      ],
      layout: { x: 500, y: 24 },
    },
  ],
  connections: [
    {
      id: "sensor-to-controller",
      type: "data",
      from: { childId: "sensor", portId: "humidity" },
      to: { childId: "controller", portId: "humidity" },
    },
    {
      id: "controller-to-humidifier",
      type: "control",
      from: { childId: "controller", portId: "command" },
      to: { childId: "humidifier", portId: "power" },
      rules: [
        { when: { equals: "on" }, then: { kind: "force-state", state: "on" } },
        { when: { equals: "off" }, then: { kind: "force-state", state: "off" } },
      ],
    },
  ],
}
