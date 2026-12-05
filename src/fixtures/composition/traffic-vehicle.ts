import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { SIGNAL_VEHICLE_DEFINITION } from "@/fixtures/declarative/signal-vehicle"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/**
 * Fixture C — Event Binding: traffic stateChanged → vehicle go/stop/caution
 */
export const TRAFFIC_VEHICLE_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "traffic-vehicle-pair",
  metadata: {
    name: "信号灯 + 车辆",
    description: "交通信号灯状态变化时通过 Event Binding 驱动车辆 go / stop / caution。",
  },
  children: [
    {
      childId: "traffic",
      label: "交通信号灯",
      definition: (() => {
        const def = cloneDefinition(TRAFFIC_LIGHT_DEFINITION)
        def.definitionId = "traffic-light-event-composite"
        for (const param of def.parameters) {
          if (param.key === "redDuration") param.default = 6
          if (param.key === "greenDuration") param.default = 6
          if (param.key === "yellowDuration") param.default = 2
        }
        def.initial = { ...def.initial, state: "red", running: false }
        return def
      })(),
      ports: [
        {
          id: "stateChanged",
          name: "状态变化",
          direction: "output",
          dataType: "event",
          kind: "event",
          bind: { kind: "state-changed" },
        },
      ],
      layout: { x: 40, y: 40 },
    },
    {
      childId: "vehicle",
      label: "信号车辆",
      definition: (() => {
        const def = cloneDefinition(SIGNAL_VEHICLE_DEFINITION)
        def.definitionId = "signal-vehicle-composite"
        def.initial = { ...def.initial, running: false }
        return def
      })(),
      ports: [
        {
          id: "signalIn",
          name: "信号入口",
          direction: "input",
          dataType: "event",
          kind: "event",
          bind: { kind: "accept-event", event: "stop" },
        },
      ],
      layout: { x: 320, y: 40 },
    },
  ],
  connections: [
    {
      id: "signal-to-vehicle",
      type: "event",
      from: { childId: "traffic", portId: "stateChanged" },
      to: { childId: "vehicle", portId: "signalIn" },
      eventMap: [
        { when: { equals: "green" }, dispatch: "go" },
        { when: { equals: "red" }, dispatch: "stop" },
        { when: { equals: "yellow" }, dispatch: "caution" },
      ],
    },
  ],
}
