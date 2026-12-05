import { HUMIDITY_CONTROL_COMPOSITION } from "@/fixtures/composition/humidity-control"
import { IRRIGATION_CONTROL_COMPOSITION } from "@/fixtures/composition/irrigation-control"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { MOCK_ASSUMPTION } from "../providers/mock"
import type { CompositionPlannerResponse } from "./contract"
import { enrichPlanFromUserRequest } from "./plan-enrich"
import type { CompositionPlan, PlannedConnection, PlannedObject } from "./types"

const TEMP_KEYWORDS = /温度控制|温控|智能温室|温室|风扇.*温度|temperature\s*control|thermostat|greenhouse/i
const HUMIDITY_KEYWORDS =
  /湿度控制|湿度传感器|加湿器|humidity\s*control|humidity\s*sensor|humidifier/i
const IRRIGATION_KEYWORDS = /灌溉|irrigation|浇水|watering/i
const GREENHOUSE_KEYWORDS = /智能温室|温室|greenhouse/i
const TRAFFIC_KEYWORDS = /交通路口|车灯.*行人|行人.*车灯|vehicle.*pedestrian|路口协作/i
const UNSUPPORTED = /三维|太阳系|流体|chemistry|电路板|3\s*d\b|solar system/i

function planFromComposition(
  composition: {
    compositionId: string
    metadata: { name: string; description?: string }
    children: Array<{
      childId: string
      label: string
      definition: { definitionId: string; metadata: { description: string } }
      ports: PlannedObject["ports"]
    }>
    connections: Array<{
      id: string
      type: PlannedConnection["type"]
      from: { childId: string; portId: string }
      to: { childId: string; portId: string }
      rules?: PlannedConnection["rules"]
      eventMap?: PlannedConnection["eventMap"]
    }>
  },
  reuseMap: Record<string, string>,
  assumption: string,
): CompositionPlan {
  const objects: PlannedObject[] = composition.children.map((child) => ({
    plannedId: child.childId,
    name: child.label,
    description: child.definition.metadata.description,
    objectType: reuseMap[child.childId] ?? child.definition.definitionId,
    source: "reuse",
    reuseRef: reuseMap[child.childId] ?? child.definition.definitionId,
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
    planId: `plan-${composition.compositionId}`,
    name: composition.metadata.name,
    description: composition.metadata.description ?? "",
    objects,
    connections,
    assumptions: [MOCK_ASSUMPTION, assumption],
    warnings: [],
    unsupported: [],
  }
}

function temperatureControlPlan(): CompositionPlan {
  return planFromComposition(
    TEMPERATURE_CONTROL_COMPOSITION,
    {
      sensor: "temperature-sensor",
      thermostat: "thermostat",
      fan: "fan",
    },
    "Mock：复用 temperature-sensor / thermostat / fan 模板",
  )
}

function humidityControlPlan(): CompositionPlan {
  return planFromComposition(
    HUMIDITY_CONTROL_COMPOSITION,
    {
      sensor: "humidity-sensor",
      controller: "humidity-controller",
      humidifier: "humidifier",
    },
    "Mock：复用 humidity-sensor / humidity-controller / humidifier 模板",
  )
}

function irrigationControlPlan(): CompositionPlan {
  return planFromComposition(
    IRRIGATION_CONTROL_COMPOSITION,
    {
      sensor: "humidity-sensor",
      controller: "irrigation-controller",
      irrigation: "irrigation",
    },
    "Mock：复用 humidity-sensor / irrigation-controller / irrigation 模板",
  )
}

/** Temperature loop + irrigation loop with distinct plannedIds for greenhouse demos. */
function greenhousePlan(): CompositionPlan {
  const temp = temperatureControlPlan()
  const irrigation = irrigationControlPlan()
  const remap: Record<string, string> = {
    sensor: "humidity-sensor",
    controller: "irrigation-controller",
    irrigation: "irrigation",
  }
  const irrigObjects = irrigation.objects.map((object) => ({
    ...object,
    plannedId: `irr-${object.plannedId}`,
    reuseRef: remap[object.plannedId] ?? object.reuseRef,
    objectType: remap[object.plannedId] ?? object.objectType,
  }))
  const irrigConnections = irrigation.connections.map((connection) => ({
    ...connection,
    plannedId: `irr-${connection.plannedId}`,
    sourceObjectId: `irr-${connection.sourceObjectId}`,
    targetObjectId: `irr-${connection.targetObjectId}`,
  }))
  return {
    planId: "plan-greenhouse",
    name: "智能温室",
    description: "温度→风扇闭环 + 湿度→灌溉闭环。",
    objects: [...temp.objects, ...irrigObjects],
    connections: [...temp.connections, ...irrigConnections],
    assumptions: [
      MOCK_ASSUMPTION,
      "Mock：温室 = temperature-sensor/thermostat/fan + humidity-sensor/irrigation-controller/irrigation",
    ],
    warnings: [],
    unsupported: [],
  }
}

function vehiclePedestrianPlan(): CompositionPlan {
  return planFromComposition(
    VEHICLE_PEDESTRIAN_COMPOSITION,
    {
      vehicle: "traffic-light",
      pedestrian: "pedestrian-light",
    },
    "Mock：复用 traffic-light / pedestrian-light 模板",
  )
}

/** Keyword heuristic for composition planner (deterministic tests / offline demo). */
export function buildMockCompositionPlanResponse(rawRequest: string): CompositionPlannerResponse {
  const text = rawRequest.trim()
  if (!text) {
    return { status: "clarification", question: "请描述想创建的系统（例如温度控制或车灯+行人灯）。" }
  }
  if (
    UNSUPPORTED.test(text) &&
    !TEMP_KEYWORDS.test(text) &&
    !HUMIDITY_KEYWORDS.test(text) &&
    !IRRIGATION_KEYWORDS.test(text) &&
    !TRAFFIC_KEYWORDS.test(text)
  ) {
    return {
      status: "unsupported",
      reason: "当前 Composition 仅支持声明式对象的 Data/Event/Control 组合，不支持三维 / 流体等需求。",
      suggestions: ["创建一个温度控制系统", "创建一个湿度控制系统", "创建车灯与行人灯协作系统"],
    }
  }

  const greenhouseFocused =
    GREENHOUSE_KEYWORDS.test(text) ||
    (IRRIGATION_KEYWORDS.test(text) &&
      (/温度|风扇|thermostat|fan|humidity|湿度/i.test(text) || TEMP_KEYWORDS.test(text)))
  if (greenhouseFocused) {
    const plan = enrichPlanFromUserRequest(greenhousePlan(), text)
    return {
      status: "success",
      understanding: "用户想要智能温室：温度→风扇闭环，湿度→灌溉闭环。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: [],
    }
  }

  const humidityFocused =
    HUMIDITY_KEYWORDS.test(text) && !/温度控制|温控器|thermostat|temperature\s*control/i.test(text)
  if (humidityFocused) {
    const plan = enrichPlanFromUserRequest(humidityControlPlan(), text)
    return {
      status: "success",
      understanding: "用户想要湿度传感器、湿度控制器与加湿器组成的自动湿度系统。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: [],
    }
  }

  if (IRRIGATION_KEYWORDS.test(text)) {
    const plan = enrichPlanFromUserRequest(irrigationControlPlan(), text)
    return {
      status: "success",
      understanding: "用户想要湿度传感器、灌溉控制器与灌溉系统组成的自动灌溉闭环。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: [],
    }
  }

  if (TEMP_KEYWORDS.test(text)) {
    const plan = enrichPlanFromUserRequest(temperatureControlPlan(), text)
    const thermostat = plan.objects.find((object) => object.reuseRef === "thermostat")
    const high = thermostat?.parameterOverrides?.highThreshold
    const low = thermostat?.parameterOverrides?.lowThreshold
    return {
      status: "success",
      understanding:
        high !== undefined || low !== undefined
          ? `用户想要温度控制系统，阈值约 开启>${high ?? 30} / 关闭<${low ?? 26}。`
          : "用户想要温度传感器、温控器与风扇组成的自动温控系统。",
      plan,
      assumptions: plan.assumptions,
      warnings: plan.warnings,
      unsupported: [],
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
      "你想创建哪类组合系统？例如：温度控制、湿度控制，或车灯与行人灯协作。",
  }
}
