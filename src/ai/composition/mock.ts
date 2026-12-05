import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { MOCK_ASSUMPTION } from "../providers/mock"
import type { CompositionPlannerResponse } from "./contract"
import type { CompositionPlan, PlannedConnection, PlannedObject } from "./types"

const TEMP_KEYWORDS = /温度控制|温控|智能温室|温室|风扇.*温度|temperature\s*control|thermostat|greenhouse/i
const TRAFFIC_KEYWORDS = /交通路口|车灯.*行人|行人.*车灯|vehicle.*pedestrian|路口协作/i
const UNSUPPORTED = /三维|太阳系|流体|chemistry|电路板|3\s*d\b|solar system/i

function temperatureControlPlan(): CompositionPlan {
  const composition = TEMPERATURE_CONTROL_COMPOSITION
  const objects: PlannedObject[] = composition.children.map((child) => ({
    plannedId: child.childId,
    name: child.label,
    description: child.definition.metadata.description,
    objectType: child.definition.definitionId,
    source: "reuse",
    reuseRef: child.definition.definitionId.replace(/-composite$/, ""),
    ports: child.ports.map((port) => ({
      id: port.id,
      name: port.name,
      direction: port.direction,
      dataType: port.dataType,
      kind: port.kind,
      bind: port.bind,
    })),
    requiredCapabilities: ["declarative"],
  }))
  // reuseRef must match catalog template ids (definitionId on fixtures).
  for (const object of objects) {
    if (object.plannedId === "sensor") object.reuseRef = "temperature-sensor"
    if (object.plannedId === "thermostat") object.reuseRef = "thermostat"
    if (object.plannedId === "fan") object.reuseRef = "fan"
  }
  const connections: PlannedConnection[] = composition.connections.map((connection) => ({
    plannedId: connection.id,
    type: connection.type,
    sourceObjectId: connection.from.childId,
    sourcePort: connection.from.portId,
    targetObjectId: connection.to.childId,
    targetPort: connection.to.portId,
    rules: connection.rules,
    eventMap: connection.eventMap,
  }))
  return {
    planId: "plan-temperature-control",
    name: composition.metadata.name,
    description: composition.metadata.description ?? "",
    objects,
    connections,
    assumptions: [MOCK_ASSUMPTION, "Mock：复用 temperature-sensor / thermostat / fan 模板"],
    warnings: [],
    unsupported: [],
  }
}

function vehiclePedestrianPlan(): CompositionPlan {
  const composition = VEHICLE_PEDESTRIAN_COMPOSITION
  const objects: PlannedObject[] = composition.children.map((child) => ({
    plannedId: child.childId,
    name: child.label,
    description: child.definition.metadata.description,
    objectType: child.definition.definitionId.includes("pedestrian")
      ? "pedestrian-light"
      : "traffic-light",
    source: "reuse",
    reuseRef: child.definition.definitionId.includes("pedestrian")
      ? "pedestrian-light"
      : "traffic-light",
    ports: child.ports.map((port) => ({
      id: port.id,
      name: port.name,
      direction: port.direction,
      dataType: port.dataType,
      kind: port.kind,
      bind: port.bind,
    })),
    requiredCapabilities: ["declarative", "control"],
  }))
  const connections: PlannedConnection[] = composition.connections.map((connection) => ({
    plannedId: connection.id,
    type: connection.type,
    sourceObjectId: connection.from.childId,
    sourcePort: connection.from.portId,
    targetObjectId: connection.to.childId,
    targetPort: connection.to.portId,
    rules: connection.rules,
    eventMap: connection.eventMap,
  }))
  return {
    planId: "plan-vehicle-pedestrian",
    name: composition.metadata.name,
    description: composition.metadata.description ?? "",
    objects,
    connections,
    assumptions: [MOCK_ASSUMPTION, "Mock：复用 traffic-light / pedestrian-light 模板"],
    warnings: [],
    unsupported: [],
  }
}

/** Keyword heuristic for composition planner (deterministic tests / offline demo). */
export function buildMockCompositionPlanResponse(rawRequest: string): CompositionPlannerResponse {
  const text = rawRequest.trim()
  if (!text) {
    return { status: "clarification", question: "请描述想创建的系统（例如温度控制或车灯+行人灯）。" }
  }
  if (UNSUPPORTED.test(text) && !TEMP_KEYWORDS.test(text) && !TRAFFIC_KEYWORDS.test(text)) {
    return {
      status: "unsupported",
      reason: "当前 Composition 仅支持声明式对象的 Data/Event/Control 组合，不支持三维 / 流体等需求。",
      suggestions: ["创建一个温度控制系统", "创建车灯与行人灯协作系统"],
    }
  }
  if (TEMP_KEYWORDS.test(text)) {
    const plan = temperatureControlPlan()
    const greenhouse = /温室|irrigation|灌溉|湿度|humidity/i.test(text)
    return {
      status: greenhouse ? "partial" : "success",
      understanding: greenhouse
        ? "用户想要带温湿度与执行器的温室系统；先交付温度→风扇闭环。"
        : "用户想要温度传感器、温控器与风扇组成的自动温控系统。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: greenhouse
        ? ["湿度传感器 / 灌溉系统：本 Mock 路径先实现温度控制子系统，完整温室作为后续扩展"]
        : [],
    }
  }
  if (TRAFFIC_KEYWORDS.test(text)) {
    const plan = vehiclePedestrianPlan()
    return {
      status: "success",
      understanding: "用户想要车辆信号灯与行人信号灯通过控制连接协作。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: [],
    }
  }
  return {
    status: "clarification",
    question:
      "你想创建哪类组合系统？例如：温度控制系统（传感器+温控器+风扇），或车灯与行人灯协作。",
  }
}
