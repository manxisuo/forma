import { describe, expect, it } from "vitest"
import { buildMockCompositionPlanResponse } from "./mock"
import {
  enrichPlanFromUserRequest,
  extractTemperatureThresholds,
} from "./plan-enrich"
import { applyParameterOverrides } from "./materialize"
import { THERMOSTAT_DEFINITION } from "@/fixtures/declarative/thermostat"
import { CompositionGenerationService } from "./service"
import { MockLLMProvider } from "@/ai/providers/mock"

describe("extractTemperatureThresholds", () => {
  it("reads Chinese 超过 / 低于 numbers", () => {
    expect(
      extractTemperatureThresholds(
        "温度超过 40℃ 开启风扇，低于 20℃ 关闭风扇",
      ),
    ).toEqual({ high: 40, low: 20 })
  })
})

describe("enrichPlanFromUserRequest", () => {
  it("adds thermostat parameterOverrides from the user request", () => {
    const response = buildMockCompositionPlanResponse(
      "创建一个温度控制系统，温度超过 40℃ 开启风扇，低于 20℃ 关闭",
    )
    expect(response.status === "success" || response.status === "partial").toBe(true)
    if (response.status !== "success" && response.status !== "partial") return
    const thermostat = response.plan.objects.find((object) => object.reuseRef === "thermostat")
    expect(thermostat?.parameterOverrides).toEqual({
      highThreshold: 40,
      lowThreshold: 20,
    })
  })

  it("does not overwrite planner-provided overrides", () => {
    const response = buildMockCompositionPlanResponse("创建一个温度控制系统")
    if (response.status !== "success" && response.status !== "partial") return
    const seeded = {
      ...response.plan,
      objects: response.plan.objects.map((object) =>
        object.reuseRef === "thermostat"
          ? {
              ...object,
              parameterOverrides: { highThreshold: 35, lowThreshold: 22 },
            }
          : object,
      ),
    }
    const enriched = enrichPlanFromUserRequest(
      seeded,
      "温度超过 40℃ 开启，低于 20℃ 关闭",
    )
    const thermostat = enriched.objects.find((object) => object.reuseRef === "thermostat")
    expect(thermostat?.parameterOverrides).toEqual({
      highThreshold: 35,
      lowThreshold: 22,
    })
  })
})

describe("applyParameterOverrides", () => {
  it("writes defaults and initial.parameters", () => {
    const result = applyParameterOverrides(
      structuredClone(THERMOSTAT_DEFINITION),
      { highThreshold: 40, lowThreshold: 20 },
      "objects.thermostat",
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.parameters.find((p) => p.key === "highThreshold")?.default).toBe(40)
    expect(result.definition.parameters.find((p) => p.key === "lowThreshold")?.default).toBe(20)
    expect(result.definition.initial.parameters).toMatchObject({
      highThreshold: 40,
      lowThreshold: 20,
    })
  })

  it("rejects out-of-range overrides", () => {
    const result = applyParameterOverrides(
      structuredClone(THERMOSTAT_DEFINITION),
      { highThreshold: 99 },
      "objects.thermostat",
    )
    expect(result.ok).toBe(false)
  })
})

describe("CompositionGenerationService thresholds", () => {
  it("materializes custom thermostat thresholds from NL", async () => {
    const service = new CompositionGenerationService(new MockLLMProvider())
    const result = await service.generate(
      "创建一个温度控制系统，包含温度传感器、温控器和风扇。温度超过 40℃ 开启风扇，低于 20℃ 关闭风扇。优先复用已有模板。",
    )
    expect(result.status).toBe("preview")
    if (result.status !== "preview") return
    const thermostat = result.definition.children.find((child) => child.childId === "thermostat")
    expect(thermostat?.definition.parameters.find((p) => p.key === "highThreshold")?.default).toBe(
      40,
    )
    expect(thermostat?.definition.parameters.find((p) => p.key === "lowThreshold")?.default).toBe(
      20,
    )
  })

  it("materializes humidity control via catalog reuse", async () => {
    const service = new CompositionGenerationService(new MockLLMProvider())
    const result = await service.generate(
      "创建一个湿度控制系统：湿度传感器、湿度控制器、加湿器。湿度低于 40% 启动加湿，高于 60% 停止。",
    )
    expect(result.status).toBe("preview")
    if (result.status !== "preview") return
    expect(result.definition.children.map((child) => child.childId).sort()).toEqual([
      "controller",
      "humidifier",
      "sensor",
    ])
    const controller = result.definition.children.find((child) => child.childId === "controller")
    expect(controller?.definition.parameters.find((p) => p.key === "lowThreshold")?.default).toBe(40)
    expect(controller?.definition.parameters.find((p) => p.key === "highThreshold")?.default).toBe(60)
  })
})

describe("enrichVehiclePedestrianCollaboration", () => {
  it("injects hold/gate control links when DeepSeek omits them", async () => {
    const { enrichVehiclePedestrianCollaboration } = await import("./plan-enrich")
    const plan = enrichVehiclePedestrianCollaboration({
      planId: "p",
      name: "路口",
      description: "",
      assumptions: [],
      warnings: [],
      unsupported: [],
      objects: [
        {
          plannedId: "car",
          name: "车辆信号灯",
          description: "",
          objectType: "traffic-light",
          source: "reuse",
          reuseRef: "traffic-light",
          ports: [],
          requiredCapabilities: [],
        },
        {
          plannedId: "walk",
          name: "行人信号灯",
          description: "",
          objectType: "pedestrian-light",
          source: "reuse",
          reuseRef: "pedestrian-light",
          ports: [],
          requiredCapabilities: [],
        },
      ],
      connections: [],
    })
    expect(plan.connections).toHaveLength(2)
    expect(plan.connections.every((c) => c.type === "control")).toBe(true)
    const walk = plan.objects.find((o) => o.plannedId === "walk")
    expect(walk?.ports.map((p) => p.id).sort()).toEqual(["gate", "hold"])
  })
})

describe("catalog match for generate plans", () => {
  it("maps humidity-sensor generate plans onto the catalog template", async () => {
    const { materializePlanObjects } = await import("./materialize")
    const { buildCompositionCapabilityCatalog } = await import("./catalog")
    const { MockLLMProvider } = await import("@/ai/providers/mock")
    const catalog = buildCompositionCapabilityCatalog()
    const provider = new MockLLMProvider()
    const result = await materializePlanObjects(
      {
        planId: "p",
        name: "t",
        description: "",
        assumptions: [],
        warnings: [],
        unsupported: [],
        objects: [
          {
            plannedId: "humidity-sensor",
            name: "湿度传感器",
            description: "相对湿度",
            objectType: "humidity-sensor",
            source: "generate",
            generationSpec: {
              request: "创建湿度传感器，带输出端口绑定 parameter:humidity",
            },
            ports: [
              {
                id: "humidity",
                name: "湿度",
                direction: "output",
                dataType: "number",
                bind: { kind: "parameter", key: "humidity" },
              },
            ],
            requiredCapabilities: [],
          },
        ],
        connections: [],
      },
      catalog,
      provider,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.objects[0].source).toBe("reuse")
    expect(result.objects[0].definition.parameters.some((p) => p.key === "humidity")).toBe(true)
    // Catalog hit should not call nested object generation.
    expect(provider.requests).toHaveLength(0)
  })

  it("maps irrigation_system generate plans onto the irrigation actuator template", async () => {
    const { materializePlanObjects } = await import("./materialize")
    const { buildCompositionCapabilityCatalog } = await import("./catalog")
    const { MockLLMProvider } = await import("@/ai/providers/mock")
    const catalog = buildCompositionCapabilityCatalog()
    const provider = new MockLLMProvider()
    const result = await materializePlanObjects(
      {
        planId: "p",
        name: "t",
        description: "",
        assumptions: [],
        warnings: [],
        unsupported: [],
        objects: [
          {
            plannedId: "irrigation_system",
            name: "灌溉系统",
            description: "浇水执行器",
            objectType: "irrigation-system",
            source: "generate",
            generationSpec: {
              request: "创建灌溉系统，带输入端口绑定 force-state",
            },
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
            requiredCapabilities: [],
          },
          {
            plannedId: "irrigation_controller",
            name: "灌溉控制器",
            description: "根据湿度控制灌溉",
            objectType: "irrigation-controller",
            source: "generate",
            generationSpec: {
              request: "创建灌溉控制器",
            },
            ports: [
              {
                id: "humidity",
                name: "当前湿度",
                direction: "input",
                dataType: "number",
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
            requiredCapabilities: [],
          },
        ],
        connections: [],
      },
      catalog,
      provider,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(
      result.objects.map((object) => object.definition.metadata.name).sort(),
    ).toEqual(["灌溉控制器", "灌溉系统"])
    expect(result.objects.every((object) => object.source === "reuse")).toBe(true)
    expect(provider.requests).toHaveLength(0)
  })
})
