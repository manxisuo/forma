import type { PlannedConnection, PlannedObject, PlannedPort, CompositionPlan } from "./types"

export interface ThresholdPair {
  high?: number
  low?: number
}

/**
 * Extract hysteresis thresholds from NL when the user names concrete numbers.
 * Prefer "超过/高于/above" as high and "低于/小于/below" as low.
 */
export function extractTemperatureThresholds(text: string): ThresholdPair {
  const highMatch = text.match(
    /(?:超过|高于|大于|above|over|higher\s+than|>\s*)\s*(-?\d+(?:\.\d+)?)\s*(?:℃|°C|度|%)?/i,
  )
  const lowMatch = text.match(
    /(?:低于|小于|below|under|lower\s+than|<\s*)\s*(-?\d+(?:\.\d+)?)\s*(?:℃|°C|度|%)?/i,
  )
  const high = highMatch ? Number(highMatch[1]) : undefined
  const low = lowMatch ? Number(lowMatch[1]) : undefined
  return {
    high: high !== undefined && Number.isFinite(high) ? high : undefined,
    low: low !== undefined && Number.isFinite(low) ? low : undefined,
  }
}

function refOf(object: PlannedObject): string {
  return `${object.reuseRef ?? ""} ${object.objectType ?? ""} ${object.name} ${object.plannedId}`.toLowerCase()
}

function isThermostatObject(object: PlannedObject): boolean {
  const ref = refOf(object)
  return ref.includes("thermostat") || ref.includes("温控")
}

function isHumidityControllerObject(object: PlannedObject): boolean {
  const ref = refOf(object)
  return (
    ref.includes("humidity-controller") ||
    ref.includes("irrigation-controller") ||
    ref.includes("湿度控制") ||
    ref.includes("灌溉控制")
  )
}

function isVehicleLightObject(object: PlannedObject): boolean {
  const ref = refOf(object)
  return (
    ref.includes("traffic-light") ||
    ref.includes("vehicle") ||
    /车灯|车辆信号|机动车/.test(ref)
  )
}

function isPedestrianLightObject(object: PlannedObject): boolean {
  const ref = refOf(object)
  return ref.includes("pedestrian") || /行人|人行/.test(ref)
}

const VEHICLE_PHASE_PORT: PlannedPort = {
  id: "phase",
  name: "当前相位",
  direction: "output",
  dataType: "string",
  kind: "data",
  bind: { kind: "currentState" },
}

const PEDESTRIAN_HOLD_PORT: PlannedPort = {
  id: "hold",
  name: "强制状态",
  direction: "input",
  dataType: "string",
  kind: "control",
  bind: { kind: "force-state" },
}

const PEDESTRIAN_GATE_PORT: PlannedPort = {
  id: "gate",
  name: "允许运行",
  direction: "input",
  dataType: "boolean",
  kind: "control",
  bind: { kind: "running" },
}

function ensurePort(object: PlannedObject, port: PlannedPort): PlannedObject {
  if (object.ports.some((existing) => existing.id === port.id)) return object
  return { ...object, ports: [...object.ports, structuredClone(port)] }
}

function hasControlLink(
  connections: PlannedConnection[],
  fromId: string,
  toId: string,
  toPort: string,
): boolean {
  return connections.some(
    (connection) =>
      connection.type === "control" &&
      connection.sourceObjectId === fromId &&
      connection.targetObjectId === toId &&
      connection.targetPort === toPort &&
      Array.isArray(connection.rules) &&
      connection.rules.length > 0,
  )
}

/**
 * Ensure vehicle ↔ pedestrian plans have the standard Control Binding pair.
 * DeepSeek often creates two lights without hold/gate wiring, so they look independent.
 */
export function enrichVehiclePedestrianCollaboration(plan: CompositionPlan): CompositionPlan {
  const vehicle = plan.objects.find(isVehicleLightObject)
  const pedestrian = plan.objects.find(isPedestrianLightObject)
  if (!vehicle || !pedestrian || vehicle.plannedId === pedestrian.plannedId) return plan

  let objects = plan.objects.map((object) => {
    if (object.plannedId === vehicle.plannedId) return ensurePort(object, VEHICLE_PHASE_PORT)
    if (object.plannedId === pedestrian.plannedId) {
      return ensurePort(ensurePort(object, PEDESTRIAN_HOLD_PORT), PEDESTRIAN_GATE_PORT)
    }
    return object
  })

  const connections = [...plan.connections]
  const assumptions = [...plan.assumptions]
  let changed = false

  if (!hasControlLink(connections, vehicle.plannedId, pedestrian.plannedId, "hold")) {
    connections.push({
      plannedId: "vehicle-holds-pedestrian",
      type: "control",
      sourceObjectId: vehicle.plannedId,
      sourcePort: "phase",
      targetObjectId: pedestrian.plannedId,
      targetPort: "hold",
      description: "车灯绿/黄时强制行人停止",
      rules: [
        { when: { equals: "green" }, then: { kind: "force-state", state: "stop" } },
        { when: { equals: "yellow" }, then: { kind: "force-state", state: "stop" } },
      ],
    })
    changed = true
  }

  if (!hasControlLink(connections, vehicle.plannedId, pedestrian.plannedId, "gate")) {
    connections.push({
      plannedId: "vehicle-gates-pedestrian",
      type: "control",
      sourceObjectId: vehicle.plannedId,
      sourcePort: "phase",
      targetObjectId: pedestrian.plannedId,
      targetPort: "gate",
      description: "车灯红灯时允许行人自主运行，绿/黄时暂停行人",
      rules: [
        { when: { equals: "green" }, then: { kind: "set-running", running: false } },
        { when: { equals: "yellow" }, then: { kind: "set-running", running: false } },
        { when: { equals: "red" }, then: { kind: "set-running", running: true } },
      ],
    })
    changed = true
  }

  // Prefer composition-tuned reuse refs when planner used vague types.
  objects = objects.map((object) => {
    if (object.plannedId === vehicle.plannedId && object.source === "reuse" && !object.reuseRef) {
      changed = true
      return { ...object, reuseRef: "traffic-light", objectType: "traffic-light" }
    }
    if (
      object.plannedId === pedestrian.plannedId &&
      object.source === "reuse" &&
      !object.reuseRef
    ) {
      changed = true
      return { ...object, reuseRef: "pedestrian-light", objectType: "pedestrian-light" }
    }
    return object
  })

  if (!changed) {
    // Ports may have been added even when connections already existed.
    const portsChanged =
      JSON.stringify(objects.map((o) => o.ports)) !== JSON.stringify(plan.objects.map((o) => o.ports))
    if (!portsChanged) return plan
  } else {
    assumptions.push(
      "已补全车灯→行人灯 Control 连接：绿/黄强制停止并暂停；红灯允许行人自主通行。",
    )
  }

  return {
    ...plan,
    objects,
    connections,
    assumptions,
  }
}

function enrichThresholdOverrides(
  plan: CompositionPlan,
  userRequest: string,
): CompositionPlan {
  const thresholds = extractTemperatureThresholds(userRequest)
  if (thresholds.high === undefined && thresholds.low === undefined) return plan

  let changed = false
  const assumptions: string[] = []
  const objects = plan.objects.map((object) => {
    const overrides = { ...(object.parameterOverrides ?? {}) }
    let localChanged = false

    if (isThermostatObject(object)) {
      if (thresholds.high !== undefined && overrides.highThreshold === undefined) {
        overrides.highThreshold = thresholds.high
        localChanged = true
      }
      if (thresholds.low !== undefined && overrides.lowThreshold === undefined) {
        overrides.lowThreshold = thresholds.low
        localChanged = true
      }
      if (localChanged) {
        assumptions.push(
          `已根据用户请求应用温控阈值：${
            thresholds.high !== undefined ? `开启>${thresholds.high}` : ""
          }${thresholds.high !== undefined && thresholds.low !== undefined ? "，" : ""}${
            thresholds.low !== undefined ? `关闭<${thresholds.low}` : ""
          }`,
        )
      }
    } else if (isHumidityControllerObject(object)) {
      if (thresholds.low !== undefined && overrides.lowThreshold === undefined) {
        overrides.lowThreshold = thresholds.low
        localChanged = true
      }
      if (thresholds.high !== undefined && overrides.highThreshold === undefined) {
        overrides.highThreshold = thresholds.high
        localChanged = true
      }
      if (localChanged) {
        assumptions.push(
          `已根据用户请求应用湿度阈值：${
            thresholds.low !== undefined ? `开启<${thresholds.low}` : ""
          }${thresholds.high !== undefined && thresholds.low !== undefined ? "，" : ""}${
            thresholds.high !== undefined ? `关闭>${thresholds.high}` : ""
          }`,
        )
      }
    }

    if (!localChanged) return object
    changed = true
    return {
      ...object,
      parameterOverrides: overrides,
    }
  })

  if (!changed) return plan
  return {
    ...plan,
    objects,
    assumptions: [...plan.assumptions, ...assumptions],
  }
}

/**
 * Fill missing overrides / collaboration wiring from the original user request and plan shape.
 */
export function enrichPlanFromUserRequest(
  plan: CompositionPlan,
  userRequest: string,
): CompositionPlan {
  return enrichVehiclePedestrianCollaboration(enrichThresholdOverrides(plan, userRequest))
}
