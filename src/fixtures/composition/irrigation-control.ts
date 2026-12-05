import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { HUMIDITY_SENSOR_DEFINITION } from "@/fixtures/declarative/humidity-sensor"
import { IRRIGATION_DEFINITION } from "@/fixtures/declarative/irrigation"
import { IRRIGATION_CONTROLLER_DEFINITION } from "@/fixtures/declarative/irrigation-controller"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/**
 * Irrigation loop: humidity sensor → irrigation controller → irrigation actuator.
 * Humidity below 40% starts watering; above 60% stops (hysteresis).
 */
export const IRRIGATION_CONTROL_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "irrigation-control",
  metadata: {
    name: "灌溉控制系统",
    description:
      "湿度传感器 → 灌溉控制器 → 灌溉系统。湿度低于 40% 开启浇水，高于 60% 关闭（滞回）。",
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
      label: "灌溉控制器",
      definition: (() => {
        const def = cloneDefinition(IRRIGATION_CONTROLLER_DEFINITION)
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
          name: "灌溉指令",
          direction: "output",
          dataType: "string",
          kind: "control",
          bind: { kind: "currentState" },
        },
      ],
      layout: { x: 260, y: 24 },
    },
    {
      childId: "irrigation",
      label: "灌溉系统",
      definition: (() => {
        const def = cloneDefinition(IRRIGATION_DEFINITION)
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
      id: "controller-to-irrigation",
      type: "control",
      from: { childId: "controller", portId: "command" },
      to: { childId: "irrigation", portId: "power" },
      rules: [
        { when: { equals: "on" }, then: { kind: "force-state", state: "on" } },
        { when: { equals: "off" }, then: { kind: "force-state", state: "off" } },
      ],
    },
  ],
}
