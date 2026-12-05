import { describe, expect, it } from "vitest"
import { createObjectFromDefinition } from "@/core/declarative/factory"
import { evalExpr } from "@/core/declarative/expression"
import { DeclarativeObjectRuntime } from "@/core/declarative/runtime"
import type { DeclarativeState } from "@/core/declarative/types"
import type { EvolvableObject } from "@/core/evolution/types"
import { createObjectFromBlueprint } from "@/core/object/factory"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { MockLLMProvider, type MockStep } from "../providers/mock"
import { parseEvolutionResponse } from "./contract"
import { buildEvolutionContext, buildEvolutionPrompt, EVOLUTION_PROMPT_MARKER } from "./prompt"
import { ObjectEvolutionService, type EvolutionResult } from "./service"

function trafficLight(): EvolvableObject {
  const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
  if (!created.ok) throw new Error(created.message)
  return {
    id: created.id,
    objectType: "declarative",
    name: created.name,
    revision: 3,
    state: created.state,
  }
}

function spring(): EvolvableObject {
  const created = createObjectFromBlueprint({
    schemaVersion: 1,
    objectType: "spring-oscillator",
    name: "弹簧振子",
    parameters: { mass: 1, stiffness: 8, damping: 0.4 },
  })
  if (!created.ok) throw new Error(created.message)
  return {
    id: created.id,
    objectType: "spring-oscillator",
    name: created.name,
    revision: 1,
    state: created.state,
  }
}

function previewOf(result: EvolutionResult) {
  if (result.status !== "preview")
    throw new Error(`expected preview, got ${JSON.stringify(result)}`)
  return result
}

const success = (ops: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    status: "success",
    understanding: "u",
    plan: ["p"],
    patch: { summary: "scripted", ops },
    assumptions: [],
    warnings: [],
    ...extra,
  })

describe("evolution response contract", () => {
  it("parses success / unsupported / clarification and defaults optional lists", () => {
    const ok = parseEvolutionResponse(
      JSON.stringify({ status: "success", patch: { summary: "s", ops: [{ op: "x" }] } }),
    )
    expect(ok.ok && ok.value.status).toBe("success")
    expect(parseEvolutionResponse('{"status":"unsupported","reason":"r"}').ok).toBe(true)
    expect(parseEvolutionResponse('{"status":"clarification","question":"q"}').ok).toBe(true)
  })

  it("rejects missing patch, empty ops, partial without unsupported and fences are tolerated", () => {
    expect(parseEvolutionResponse('{"status":"success"}').ok).toBe(false)
    expect(parseEvolutionResponse('{"status":"success","patch":{"summary":"s","ops":[]}}').ok).toBe(
      false,
    )
    expect(
      parseEvolutionResponse('{"status":"partial","patch":{"summary":"s","ops":[{"op":"x"}]}}').ok,
    ).toBe(false)
    expect(parseEvolutionResponse("not json").ok).toBe(false)
    const fenced = "```json\n" + success([{ op: "x" }]) + "\n```"
    expect(parseEvolutionResponse(fenced).ok).toBe(true)
  })
})

describe("evolution prompt", () => {
  it("contains the marker, the generated op catalog and a JSON user message with the object", () => {
    const object = trafficLight()
    const prompt = buildEvolutionPrompt(buildEvolutionContext(object), "绿灯改成 30 秒")
    expect(prompt.system).toContain(EVOLUTION_PROMPT_MARKER)
    expect(prompt.system).toContain("- set-parameter ")
    expect(prompt.system).toContain("- update-scene-node ")
    expect(prompt.system).toContain("spring-oscillator: set-property keys")
    expect(prompt.system).toContain("states <=") // declarative reference
    const user = JSON.parse(prompt.user) as {
      request: string
      object: { revision: number; kind: string }
    }
    expect(user.request).toBe("绿灯改成 30 秒")
    expect(user.object.revision).toBe(3)
    expect(user.object.kind).toBe("declarative")
    expect(prompt.system).not.toContain("绿灯改成 30 秒")
  })

  it("shows builtin objects only through their evolvable properties", () => {
    const context = buildEvolutionContext(spring())
    expect(context.kind).toBe("builtin")
    if (context.kind === "builtin") {
      expect(context.evolvableProperties).toEqual(["mass", "k", "damping"])
      expect(context.properties.mass).toBe(1)
    }
  })
})

describe("ObjectEvolutionService with the Mock provider", () => {
  const service = new ObjectEvolutionService(new MockLLMProvider())

  it("turns a green-duration request into a set-parameter patch stamped with the base revision", async () => {
    const object = trafficLight()
    const result = previewOf(await service.evolve(object, "把绿灯时长改成 30 秒"))
    expect(result.patch.baseRevision).toBe(3)
    expect(result.patch.objectId).toBe(object.id)
    expect(result.patch.ops).toEqual([{ op: "set-parameter", key: "greenDuration", value: 30 }])
    expect(result.candidate.diff.changeCount).toBe(1)
    expect(result.assumptions.join()).toContain("Mock")
    expect((object.state as DeclarativeState).parameters.greenDuration).toBe(20)
  })

  it("also understands the greenDuration key and does not mistake other numbers", async () => {
    const object = trafficLight()
    const byKey = previewOf(await service.evolve(object, "greenDuration 30"))
    expect(byKey.patch.ops).toEqual([{ op: "set-parameter", key: "greenDuration", value: 30 }])
    const noChange = await service.evolve(object, "让绿灯在最后 3 秒更醒目")
    expect(noChange.status).toBe("clarification")
  })

  it("scripts a blink as computed + scene binding ops that actually blink", async () => {
    const object = trafficLight()
    const result = previewOf(await service.evolve(object, "让绿灯闪烁"))
    expect(result.patch.ops.map((op) => op.op)).toEqual(["add-computed", "update-scene-node"])
    const byId = Object.fromEntries(result.candidate.diff.sections.map((s) => [s.id, s.entries]))
    expect(byId.computed[0]).toMatchObject({ kind: "added", id: "blinkOn" })
    expect(byId.presentation.length).toBeGreaterThan(0)
    expect(byId.parameters).toEqual([])

    const next = result.candidate.candidateState as DeclarativeState
    const lamp = next.definition.presentation.scene.children?.[3]
    const fill = lamp?.bindings?.fill
    if (!fill) throw new Error("no fill binding")
    const fillAt = (elapsed: number) => {
      const restored = DeclarativeObjectRuntime.restore({
        ...next,
        currentState: "green",
        elapsedInState: elapsed,
      })
      if (!restored.ok) throw new Error(restored.message)
      const value = evalExpr(fill, restored.runtime.getEnv())
      return value.ok ? value.value : value.error
    }
    expect(fillAt(5)).toBe("#22c55e") // not in the last 3 seconds: steady
    expect(fillAt(17.2)).toBe("#22c55e") // last 3 s, "on" half
    expect(fillAt(17.7)).toBe("#10361d") // last 3 s, "off" half
  })

  it("combines parameter and blink changes in one patch", async () => {
    const result = previewOf(
      await service.evolve(trafficLight(), "把绿灯时长改成 30 秒并让绿灯闪烁"),
    )
    expect(result.patch.ops.map((op) => op.op)).toEqual([
      "set-parameter",
      "add-computed",
      "update-scene-node",
    ])
  })

  it("evolves a built-in spring through set-property and refuses tcp", async () => {
    const result = previewOf(await service.evolve(spring(), "把质量改成 2kg"))
    expect(result.patch.ops).toEqual([{ op: "set-property", key: "mass", value: 2 }])
    expect(result.candidate.diff.sections[0].entries[0].after).toBe("2 kg")

    const tcp = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: "tcp-state-machine",
      name: "tcp",
      parameters: { scenario: "client-handshake" },
    })
    if (!tcp.ok) throw new Error(tcp.message)
    const refused = await service.evolve(
      { id: tcp.id, objectType: "tcp-state-machine", name: "tcp", revision: 1, state: tcp.state },
      "增加一个 TIME_WAIT 之后的新状态",
    )
    expect(refused.status).toBe("unsupported")
  })

  it("reports an empty request as failed without calling the provider", async () => {
    const provider = new MockLLMProvider()
    const result = await new ObjectEvolutionService(provider).evolve(trafficLight(), "   ")
    expect(result.status).toBe("failed")
    expect(provider.requests).toHaveLength(0)
  })
})

describe("ObjectEvolutionService with scripted responses", () => {
  const run = (script: MockStep[], object = trafficLight(), maxRepairs?: number) => {
    const provider = new MockLLMProvider({ script })
    return {
      provider,
      result: new ObjectEvolutionService(provider).evolve(object, "改一下", { maxRepairs }),
    }
  }

  it("repairs an invalid patch once, feeding the validation issues back", async () => {
    const bad = success([{ op: "update-transition", id: "nope", patch: { to: "red" } }])
    const good = success([{ op: "set-parameter", key: "redDuration", value: 30 }])
    const { provider, result } = run([
      { kind: "raw", content: bad },
      { kind: "raw", content: good },
    ])
    const preview = previewOf(await result)
    expect(preview.diagnostics.repairCount).toBe(1)
    expect(provider.requests).toHaveLength(2)
    expect(provider.requests[1].messages.at(-1)?.content).toContain('no transition with id "nope"')
  })

  it("fails after the repair budget and never previews an invalid patch", async () => {
    const bad = success([{ op: "remove-state", id: "yellow" }])
    const { result } = run([
      { kind: "raw", content: bad },
      { kind: "raw", content: bad },
    ])
    const outcome = await result
    expect(outcome.status).toBe("failed")
    if (outcome.status === "failed") expect(outcome.error).toContain("yellow")
  })

  it("does not trust a model-supplied baseRevision / objectId", async () => {
    const sneaky = JSON.stringify({
      status: "success",
      patch: {
        summary: "s",
        ops: [{ op: "set-parameter", key: "redDuration", value: 30 }],
        baseRevision: 99,
        objectId: "obj-evil0000",
      },
    })
    const object = trafficLight()
    const { result } = run([{ kind: "raw", content: sneaky }], object)
    const preview = previewOf(await result)
    expect(preview.patch.baseRevision).toBe(object.revision)
    expect(preview.patch.objectId).toBe(object.id)
  })

  it("maps structurally unsupported requests to an unsupported result without repair", async () => {
    const op = success([{ op: "set-property", key: "greenDuration", value: 30 }])
    const { provider, result } = run([{ kind: "raw", content: op }])
    const outcome = await result
    expect(outcome.status).toBe("unsupported")
    expect(provider.requests).toHaveLength(1)
  })

  it("passes through unsupported and clarification replies and supports cancellation", async () => {
    const unsupported = await run([
      {
        kind: "response",
        response: { status: "unsupported", reason: "no", suggestions: [] } as never,
      },
    ]).result
    expect(unsupported.status).toBe("unsupported")
    const clarification = await run([
      { kind: "response", response: { status: "clarification", question: "which?" } as never },
    ]).result
    expect(clarification.status).toBe("clarification")

    const controller = new AbortController()
    controller.abort()
    const cancelled = await new ObjectEvolutionService(new MockLLMProvider()).evolve(
      trafficLight(),
      "把绿灯时长改成 30 秒",
      { signal: controller.signal },
    )
    expect(cancelled.status).toBe("cancelled")
  })

  it("surfaces provider errors as failed", async () => {
    const outcome = await run([{ kind: "error", error: "network" }]).result
    expect(outcome.status).toBe("failed")
  })
})
