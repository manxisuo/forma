import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { PEDESTRIAN_LIGHT_DEFINITION } from "@/fixtures/declarative/pedestrian-light"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/** Shorter pedestrian phases so collaboration is visible quickly in demos. */
function pedestrianForComposite(): DeclarativeObjectDefinition {
  const def = cloneDefinition(PEDESTRIAN_LIGHT_DEFINITION)
  def.definitionId = "pedestrian-light-composite"
  for (const param of def.parameters) {
    if (param.key === "stopDuration") param.default = 8
    if (param.key === "walkDuration") param.default = 6
    if (param.key === "flashDuration") param.default = 3
  }
  // Start stopped; composition control will allow walk when vehicle is red.
  def.initial = { ...def.initial, state: "stop", running: false }
  return def
}

function vehicleForComposite(): DeclarativeObjectDefinition {
  const def = cloneDefinition(TRAFFIC_LIGHT_DEFINITION)
  def.definitionId = "vehicle-light-composite"
  for (const param of def.parameters) {
    if (param.key === "redDuration") param.default = 12
    if (param.key === "greenDuration") param.default = 10
    if (param.key === "yellowDuration") param.default = 3
  }
  // Start red so pedestrians may walk after composition resumes.
  def.initial = { ...def.initial, state: "red", running: false }
  return def
}

/**
 * Hand-authored minimal composition: vehicle traffic light controls a pedestrian light.
 * No LLM, no dedicated domain models — two declarative fixtures + control bindings.
 *
 * Semantics:
 * - vehicle green/yellow → force pedestrian stop + pause pedestrian
 * - vehicle red → allow pedestrian to run its own walk/flash/stop cycle
 */
export const VEHICLE_PEDESTRIAN_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "vehicle-pedestrian-pair",
  metadata: {
    name: "车灯 + 行人灯",
    description:
      "车辆信号灯与行人信号灯通过控制连接协作：车灯绿灯/黄灯时行人必须停止；车灯红灯时行人可自主通行。",
  },
  children: [
    {
      childId: "vehicle",
      label: "车辆信号灯",
      definition: vehicleForComposite(),
      ports: [
        {
          id: "phase",
          name: "当前相位",
          direction: "output",
          dataType: "string",
          bind: { kind: "currentState" },
        },
      ],
      layout: { x: 40, y: 40 },
    },
    {
      childId: "pedestrian",
      label: "行人信号灯",
      definition: pedestrianForComposite(),
      ports: [
        {
          id: "hold",
          name: "强制状态",
          direction: "input",
          dataType: "string",
          bind: { kind: "force-state" },
        },
        {
          id: "gate",
          name: "允许运行",
          direction: "input",
          dataType: "boolean",
          bind: { kind: "running" },
        },
        {
          id: "phase",
          name: "当前相位",
          direction: "output",
          dataType: "string",
          bind: { kind: "currentState" },
        },
      ],
      layout: { x: 320, y: 40 },
    },
  ],
  connections: [
    {
      id: "vehicle-holds-pedestrian",
      type: "control",
      from: { childId: "vehicle", portId: "phase" },
      to: { childId: "pedestrian", portId: "hold" },
      rules: [
        { when: { equals: "green" }, then: { kind: "force-state", state: "stop" } },
        { when: { equals: "yellow" }, then: { kind: "force-state", state: "stop" } },
      ],
    },
    {
      id: "vehicle-gates-pedestrian",
      type: "control",
      from: { childId: "vehicle", portId: "phase" },
      to: { childId: "pedestrian", portId: "gate" },
      rules: [
        { when: { equals: "green" }, then: { kind: "set-running", running: false } },
        { when: { equals: "yellow" }, then: { kind: "set-running", running: false } },
        { when: { equals: "red" }, then: { kind: "set-running", running: true } },
      ],
    },
  ],
}
