import { describe, expect, it } from "vitest"
import { CompositeRuntime } from "@/core/composition/runtime"
import { MockLLMProvider } from "@/ai/providers/mock"
import { buildCompositionCapabilityCatalog } from "./catalog"
import {
  normalizeControlRule,
  validateCompositionPlan,
  validatePlanPortRefs,
} from "./plan-validate"
import { buildMockCompositionPlanResponse } from "./mock"
import { CompositionGenerationService } from "./service"

describe("normalizeControlRule", () => {
  it("accepts the canonical force-state shape", () => {
    expect(
      normalizeControlRule({
        when: { equals: "on" },
        then: { kind: "force-state", state: "on" },
      }),
    ).toEqual({ when: { equals: "on" }, then: { kind: "force-state", state: "on" } })
  })

  it("normalizes common DeepSeek-style variants", () => {
    expect(normalizeControlRule({ when: "on", then: { kind: "force-state", state: "on" } })).toEqual(
      {
        when: { equals: "on" },
        then: { kind: "force-state", state: "on" },
      },
    )
    expect(normalizeControlRule({ when: { equals: "off" }, then: { "force-state": "off" } })).toEqual(
      {
        when: { equals: "off" },
        then: { kind: "force-state", state: "off" },
      },
    )
    expect(normalizeControlRule({ when: { eq: "red" }, action: { kind: "set-running", running: true } })).toEqual(
      {
        when: { equals: "red" },
        then: { kind: "set-running", running: true },
      },
    )
  })

  it("rejects rules missing then.kind", () => {
    expect(normalizeControlRule({ when: { equals: "on" }, then: { state: "on" } })).toBeNull()
  })
})

describe("composition planner mock", () => {
  it("builds a temperature-control plan that validates against the catalog", () => {
    const catalog = buildCompositionCapabilityCatalog()
    const response = buildMockCompositionPlanResponse(
      "创建一个温度控制系统，温度超过 30 开启风扇",
    )
    expect(response.status).toBe("success")
    if (response.status !== "success" && response.status !== "partial") return
    const validated = validateCompositionPlan(response.plan, catalog)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    expect(validatePlanPortRefs(validated.value)).toEqual([])
  })

  it("normalizes malformed control rules during plan validation", () => {
    const catalog = buildCompositionCapabilityCatalog()
    const response = buildMockCompositionPlanResponse("创建一个温度控制系统")
    expect(response.status === "success" || response.status === "partial").toBe(true)
    if (response.status !== "success" && response.status !== "partial") return
    const plan = structuredClone(response.plan)
    const control = plan.connections.find((c) => c.type === "control")
    expect(control).toBeTruthy()
    if (!control) return
    control.rules = [
      { when: "on" as unknown as { equals: string }, then: { "force-state": "on" } as never },
      { when: { equals: "off" }, then: { "force-state": "off" } as never },
    ]
    const validated = validateCompositionPlan(plan, catalog)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    expect(validated.value.connections.find((c) => c.type === "control")?.rules).toEqual([
      { when: { equals: "on" }, then: { kind: "force-state", state: "on" } },
      { when: { equals: "off" }, then: { kind: "force-state", state: "off" } },
    ])
  })

  it("builds a greenhouse plan with temperature and irrigation loops", () => {
    const catalog = buildCompositionCapabilityCatalog()
    const response = buildMockCompositionPlanResponse("创建一个智能温室，控制风扇和灌溉")
    expect(response.status).toBe("success")
    if (response.status !== "success") return
    const validated = validateCompositionPlan(response.plan, catalog)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    const refs = validated.value.objects.map((object) => object.reuseRef).sort()
    expect(refs).toEqual([
      "fan",
      "humidity-sensor",
      "irrigation",
      "irrigation-controller",
      "temperature-sensor",
      "thermostat",
    ])
  })

  it("reuses humidity templates for humidity-control requests", () => {
    const catalog = buildCompositionCapabilityCatalog()
    const response = buildMockCompositionPlanResponse(
      "创建一个湿度控制系统：湿度传感器、湿度控制器、加湿器。湿度低于 40% 启动加湿，高于 60% 停止。",
    )
    expect(response.status).toBe("success")
    if (response.status !== "success") return
    const validated = validateCompositionPlan(response.plan, catalog)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    expect(validated.value.objects.map((object) => object.reuseRef).sort()).toEqual([
      "humidifier",
      "humidity-controller",
      "humidity-sensor",
    ])
    const controller = validated.value.objects.find((object) => object.reuseRef === "humidity-controller")
    expect(controller?.parameterOverrides).toEqual({
      lowThreshold: 40,
      highThreshold: 60,
    })
  })

  it("asks for clarification when the request is vague", () => {
    const response = buildMockCompositionPlanResponse("做个系统")
    expect(response.status).toBe("clarification")
  })
})

describe("CompositionGenerationService", () => {
  it("produces an isolated temperature-control preview via Mock", async () => {
    const provider = new MockLLMProvider()
    const service = new CompositionGenerationService(provider)
    const result = await service.generate(
      "创建一个温度控制系统，包含温度传感器、温控器和风扇",
    )
    expect(result.status).toBe("preview")
    if (result.status !== "preview") return

    expect(result.diagnostics.provider).toBe("mock")
    expect(result.diagnostics.materializationLog).toHaveLength(3)
    expect(result.diagnostics.materializationLog.every((entry) => entry.ok && entry.source === "reuse")).toBe(
      true,
    )
    expect(result.summary.objects).toHaveLength(3)
    expect(result.summary.connections).toHaveLength(2)
    expect(result.definition.children.map((c) => c.childId).sort()).toEqual([
      "fan",
      "sensor",
      "thermostat",
    ])

    // Preview runtime must be creatable and not leave formal side effects.
    const created = CompositeRuntime.create(result.definition, { startRunning: false })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const sensor = created.runtime.getChild("sensor")
    const fan = created.runtime.getChild("fan")
    expect(sensor && fan).toBeTruthy()
    sensor?.setParameter("temperature", 32)
    created.runtime.resumeAll()
    for (let i = 0; i < 20; i += 1) created.runtime.tick(0.25)
    expect(fan?.getSnapshot().currentState).toBe("on")

    sensor?.setParameter("temperature", 24)
    for (let i = 0; i < 20; i += 1) created.runtime.tick(0.25)
    expect(fan?.getSnapshot().currentState).toBe("off")
    created.runtime.dispose()
  })

  it("returns unsupported for 3D requests", async () => {
    const service = new CompositionGenerationService(new MockLLMProvider())
    const result = await service.generate("创建三维太阳系模拟系统")
    expect(result.status).toBe("unsupported")
    if (result.status !== "unsupported") return
    expect(result.diagnostics.provider).toBe("mock")
    expect(result.diagnostics.stages).toContain("planning")
  })

  it("uses the injected provider for planner calls (no silent mock swap)", async () => {
    const provider = new MockLLMProvider()
    const service = new CompositionGenerationService(provider)
    await service.generate("创建一个温度控制系统")
    expect(provider.requests.length).toBeGreaterThanOrEqual(1)
    const system = provider.requests[0].messages.find((m) => m.role === "system")?.content ?? ""
    expect(system).toContain("FORMA_COMPOSITION_PLANNER_V1")
  })

  it("interactive candidate session can drive a mock temperature preview", async () => {
    const { CandidateRuntimeSession } = await import("./candidate-session")
    const service = new CompositionGenerationService(new MockLLMProvider())
    const result = await service.generate(
      "创建一个温度控制系统，包含温度传感器、温控器和风扇",
    )
    expect(result.status).toBe("preview")
    if (result.status !== "preview") return

    const sessionResult = CandidateRuntimeSession.create(result.previewState, {
      id: "it-temp-preview",
    })
    expect(sessionResult.ok).toBe(true)
    if (!sessionResult.ok) return
    const session = sessionResult.session
    session.getRuntime().getChild("sensor")!.setParameter("temperature", 35)
    session.notifyExternalChange()
    session.resume()
    session.tickSteps(20)
    expect(session.getRuntime().getChild("fan")!.getSnapshot().currentState).toBe("on")
    const handoff = session.getSnapshot()
    session.dispose()
    expect(handoff.childStates.sensor.parameters.temperature).toBe(35)
  })

  it("greenhouse and traffic mock plans restore into candidate sessions", async () => {
    const { CandidateRuntimeSession } = await import("./candidate-session")
    const service = new CompositionGenerationService(new MockLLMProvider())
    for (const request of [
      "创建一个智能温室，控制风扇和灌溉",
      "创建车灯与行人灯协作的交通路口系统",
    ]) {
      const result = await service.generate(request)
      expect(result.status).toBe("preview")
      if (result.status !== "preview") return
      const sessionResult = CandidateRuntimeSession.create(result.previewState, {
        id: `it-${result.requestId}`,
      })
      expect(sessionResult.ok).toBe(true)
      if (!sessionResult.ok) return
      expect(sessionResult.session.getRuntime().childIds().length).toBeGreaterThanOrEqual(2)
      sessionResult.session.dispose()
      sessionResult.session.dispose()
    }
  })

  it("can plan a vehicle-pedestrian composition", async () => {
    const service = new CompositionGenerationService(new MockLLMProvider())
    const result = await service.generate("创建车灯与行人灯协作的交通路口系统")
    expect(result.status).toBe("preview")
    if (result.status !== "preview") return
    expect(result.definition.connections.every((c) => c.type === "control")).toBe(true)
  })
})
