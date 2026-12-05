import { describe, expect, it } from "vitest"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateDescriptor } from "@/core/object/validate"
import { declarativeAdapter } from "./adapter"
import { createObjectFromDefinition } from "./factory"
import {
  createRuntime,
  restoreRuntime,
  tryRestoreRuntime,
  type DeclarativeObjectRuntime,
} from "./runtime"
import { bindScene } from "./svg/bind"

const lamps = (runtime: DeclarativeObjectRuntime) => {
  const bound = bindScene(runtime.definition.presentation.scene, runtime.getEnv())
  return (bound.tree?.children ?? [])
    .filter((node) => node.type === "circle")
    .map((node) => node.attrs.fill)
}

function tickSeconds(runtime: DeclarativeObjectRuntime, seconds: number, dt = 1): void {
  for (let i = 0; i < seconds / dt; i += 1) runtime.tick(dt)
}

describe("traffic light via the generic runtime (no TrafficLight model exists)", () => {
  it("starts red, running, with computed duration and remaining time", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    expect(runtime.currentState).toBe("red")
    expect(runtime.running).toBe(true)
    const env = runtime.getEnv()
    expect(env.duration).toBe(25)
    expect(env.remainingTime).toBe(25)
    expect(env.remainingSeconds).toBe(25)
    expect(env.phaseLabel).toBe("红灯")
  })

  it("cycles red -> green -> yellow -> red on simulated ticks", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    tickSeconds(runtime, 24)
    expect(runtime.currentState).toBe("red")
    expect(runtime.getEnv().remainingTime).toBe(1)
    tickSeconds(runtime, 1)
    expect(runtime.currentState).toBe("green")
    tickSeconds(runtime, 20)
    expect(runtime.currentState).toBe("yellow")
    tickSeconds(runtime, 3)
    expect(runtime.currentState).toBe("red")
    expect(runtime.getSnapshot().variables.cycles).toBe(1)
    expect(runtime.getSnapshot().history.map((h) => h.to)).toEqual(["green", "yellow", "red"])
  })

  it("is exact with fine steps and with one huge step", () => {
    const fine = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    for (let i = 0; i < 25 * 120; i += 1) fine.tick(1 / 120)
    expect(fine.currentState).toBe("green")

    const huge = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    huge.tick(25 + 20 + 3 + 25 + 1)
    expect(huge.currentState).toBe("green")
    expect(huge.getSnapshot().variables.cycles).toBe(1)
    expect(huge.elapsedInState).toBeCloseTo(1, 6)
  })

  it("follows the lamp bindings for the current state", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    // circles are declared red, yellow, green
    expect(lamps(runtime)).toEqual(["#ef4444", "#4a3d0f", "#10361d"])
    runtime.dispatch("advance")
    expect(lamps(runtime)).toEqual(["#4a1d1d", "#4a3d0f", "#22c55e"])
    runtime.dispatch("advance")
    expect(lamps(runtime)).toEqual(["#4a1d1d", "#facc15", "#10361d"])
  })

  it("pause freezes time and timers; resume continues", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    tickSeconds(runtime, 10)
    const result = runtime.invoke("pause")
    expect(result.handled).toBe(true)
    expect(runtime.running).toBe(false)
    tickSeconds(runtime, 100)
    expect(runtime.currentState).toBe("red")
    expect(runtime.elapsedInState).toBe(10)

    runtime.invoke("resume")
    tickSeconds(runtime, 14)
    expect(runtime.currentState).toBe("red")
    tickSeconds(runtime, 1)
    expect(runtime.currentState).toBe("green")
  })

  it("exposes pause/resume enabled flags from the running state", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    const flags = () =>
      Object.fromEntries(runtime.behaviors().map((behavior) => [behavior.id, behavior.enabled]))
    expect(flags()).toMatchObject({ pause: true, resume: false, next: true, reset: true })
    runtime.pause()
    expect(flags()).toMatchObject({ pause: false, resume: true })
  })

  it("next advances manually, even while paused, and restarts the phase timer", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    tickSeconds(runtime, 5)
    runtime.invoke("next")
    expect(runtime.currentState).toBe("green")
    expect(runtime.elapsedInState).toBe(0)
    tickSeconds(runtime, 19)
    expect(runtime.currentState).toBe("green")
    tickSeconds(runtime, 1)
    expect(runtime.currentState).toBe("yellow")

    runtime.pause()
    runtime.invoke("next")
    expect(runtime.currentState).toBe("red")
    expect(runtime.running).toBe(false)
  })

  it("reset returns to red with fresh variables and history, keeping parameters and running", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    runtime.setParameter("redDuration", 10)
    tickSeconds(runtime, 10 + 20 + 3 + 4)
    expect(runtime.getSnapshot().variables.cycles).toBe(1)
    runtime.invoke("reset")
    const snap = runtime.getSnapshot()
    expect(snap.currentState).toBe("red")
    expect(snap.variables.cycles).toBe(0)
    expect(snap.elapsedInState).toBe(0)
    expect(snap.time).toBe(0)
    expect(snap.history).toEqual([])
    expect(snap.parameters.redDuration).toBe(10)
    expect(runtime.running).toBe(true)
  })

  it("applies parameter changes to the running phase timer", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    tickSeconds(runtime, 8)
    expect(runtime.setParameter("redDuration", 12).ok).toBe(true)
    expect(runtime.getEnv().remainingTime).toBe(4)
    tickSeconds(runtime, 4)
    expect(runtime.currentState).toBe("green")
  })

  it("rejects out-of-range, wrongly typed and read-only parameter writes", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    expect(runtime.setParameter("redDuration", 999).ok).toBe(false)
    expect(runtime.setParameter("redDuration", "x").ok).toBe(false)
    expect(runtime.setParameter("nope", 1).ok).toBe(false)
    expect(runtime.setParameter("redDuration", 25).ok).toBe(true)
    expect(runtime.getSnapshot().parameters.redDuration).toBe(25)
  })

  it("keeps two instances independent", () => {
    const a = createRuntime(TRAFFIC_LIGHT_DEFINITION, { id: "a" })
    const b = createRuntime(TRAFFIC_LIGHT_DEFINITION, {
      id: "b",
      parameterOverrides: { redDuration: 5 },
    })
    tickSeconds(a, 10)
    tickSeconds(b, 5)
    expect(a.currentState).toBe("red")
    expect(b.currentState).toBe("green")
    a.pause()
    expect(b.running).toBe(true)
    expect(a.getSnapshot().parameters.redDuration).toBe(25)
    expect(b.getSnapshot().parameters.redDuration).toBe(5)
    b.dispatch("advance")
    expect(a.getSnapshot().history).toEqual([])
    expect(b.getSnapshot().history).toHaveLength(2)
  })

  it("does not share state with the definition constant", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    expect(runtime.definition).not.toBe(TRAFFIC_LIGHT_DEFINITION)
    expect(Object.isFrozen(runtime.definition)).toBe(true)
    expect(TRAFFIC_LIGHT_DEFINITION.initial.variables.cycles).toBe(0)
  })

  it("dispose stops ticking and dispatching", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    runtime.dispose()
    runtime.tick(100)
    expect(runtime.currentState).toBe("red")
    expect(runtime.dispatch("advance").ok).toBe(false)
    expect(runtime.isDisposed).toBe(true)
  })

  it("rejects invalid parameter overrides at creation", () => {
    expect(() =>
      createRuntime(TRAFFIC_LIGHT_DEFINITION, { parameterOverrides: { redDuration: 1000 } }),
    ).toThrow()
  })
})

describe("serialize / restore", () => {
  it("round-trips authoritative state mid-cycle and continues identically", () => {
    const original = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    tickSeconds(original, 25 + 7)
    const snapshot = JSON.parse(JSON.stringify(original.getSnapshot())) as unknown
    const restored = restoreRuntime(snapshot)
    expect(restored.currentState).toBe("green")
    expect(restored.elapsedInState).toBe(7)
    expect(restored.getSnapshot()).toEqual(original.getSnapshot())

    tickSeconds(original, 13 + 3)
    tickSeconds(restored, 13 + 3)
    expect(restored.currentState).toBe("red")
    expect(restored.getSnapshot()).toEqual(original.getSnapshot())
  })

  it("keeps a fired one-shot timer from re-firing after restore", () => {
    const runtime = createRuntime(TRAFFIC_LIGHT_DEFINITION)
    runtime.dispatch("advance")
    const restored = restoreRuntime(JSON.parse(JSON.stringify(runtime.getSnapshot())))
    restored.tick(20)
    expect(restored.currentState).toBe("yellow")
  })

  it("re-validates the definition and the state on restore", () => {
    const good = createRuntime(TRAFFIC_LIGHT_DEFINITION).getSnapshot()
    const clone = () => JSON.parse(JSON.stringify(good)) as Record<string, unknown>

    const badState = clone()
    badState.currentState = "purple"
    expect(tryRestoreRuntime(badState).ok).toBe(false)

    const badParam = clone()
    ;(badParam.parameters as Record<string, unknown>).redDuration = 9999
    expect(tryRestoreRuntime(badParam).ok).toBe(false)

    const missingVar = clone()
    delete (missingVar.variables as Record<string, unknown>).cycles
    expect(tryRestoreRuntime(missingVar).ok).toBe(false)

    const evilDef = clone()
    const scene = (evilDef.definition as { presentation: { scene: { children: unknown[] } } })
      .presentation.scene
    scene.children.push({ type: "script" })
    expect(tryRestoreRuntime(evilDef).ok).toBe(false)

    const wrongId = clone()
    wrongId.definitionId = "something-else"
    expect(tryRestoreRuntime(wrongId).ok).toBe(false)

    const noDefinition = clone()
    delete noDefinition.definition
    expect(tryRestoreRuntime(noDefinition).ok).toBe(false)
  })
})

describe("ObjectAdapter integration", () => {
  const created = () => {
    const result = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION, { id: "obj-light1" })
    if (!result.ok) throw new Error(result.message)
    return result
  }

  it("creates a valid declarative descriptor", () => {
    const { descriptor, state } = created()
    expect(validateDescriptor(descriptor).ok).toBe(true)
    expect(descriptor.objectType).toBe("declarative")
    expect(descriptor.kind).toBe("state-machine")
    expect(descriptor.id).toBe("obj-light1")
    expect(descriptor.state.definitionId).toBe("traffic-light")
    expect(state.currentState).toBe("red")
    expect(declarativeAdapter.validateDomain(descriptor).ok).toBe(true)
  })

  it("projects parameters (writable), variables, computed and runtime keys", () => {
    const { descriptor } = created()
    const def = (key: string) => descriptor.propertyDefs.find((item) => item.key === key)
    expect(def("redDuration")).toMatchObject({ writable: true, min: 5, max: 60, unit: "s" })
    expect(def("cycles")?.writable).toBeUndefined()
    expect(def("remainingTime")?.writable).toBeUndefined()
    expect(def("currentState")?.writable).toBeUndefined()
    expect(descriptor.properties).toMatchObject({
      redDuration: 25,
      cycles: 0,
      duration: 25,
      remainingTime: 25,
      currentState: "red",
      stateLabel: "红灯",
      running: true,
    })
    expect(descriptor.behaviors.map((b) => b.id)).toEqual(["pause", "resume", "next", "reset"])
  })

  it("applies setProperty and invoke patches through the adapter", () => {
    const { state } = created()
    const written = declarativeAdapter.applyPatch(state, {
      op: "setProperty",
      key: "greenDuration",
      value: 30,
    })
    expect(written.ok).toBe(true)
    expect(written.state.parameters.greenDuration).toBe(30)
    expect(state.parameters.greenDuration).toBe(20)

    const stepped = declarativeAdapter.applyPatch(written.state, {
      op: "invoke",
      behaviorId: "next",
    })
    expect(stepped.ok).toBe(true)
    expect(stepped.state.currentState).toBe("green")
    expect(declarativeAdapter.describe(stepped.state).properties.duration).toBe(30)
  })

  it("rejects read-only, out-of-range and unknown patches without changing state", () => {
    const { state } = created()
    for (const patch of [
      { op: "setProperty", key: "cycles", value: 5 },
      { op: "setProperty", key: "remainingTime", value: 1 },
      { op: "setProperty", key: "redDuration", value: 1000 },
      { op: "setProperty", key: "missing", value: 1 },
      { op: "invoke", behaviorId: "nope" },
    ] as const) {
      const result = declarativeAdapter.applyPatch(state, patch)
      expect(result.ok).toBe(false)
      expect(result.state).toBe(state)
    }
  })

  it("disables resume while running via validatePatch", () => {
    const { state } = created()
    const result = declarativeAdapter.applyPatch(state, { op: "invoke", behaviorId: "resume" })
    expect(result.ok).toBe(false)
    expect(result.message).toContain("disabled")
  })

  it("restores a (JSON round-tripped) descriptor and rejects conflicting properties", () => {
    const { descriptor } = created()
    const json = JSON.parse(JSON.stringify(descriptor)) as typeof descriptor
    const restored = restoreWithAdapter(declarativeAdapter, json)
    expect(restored.ok).toBe(true)
    if (restored.ok) expect(restored.state.currentState).toBe("red")

    const lying = JSON.parse(JSON.stringify(descriptor)) as typeof descriptor
    lying.properties.currentState = "green"
    expect(restoreWithAdapter(declarativeAdapter, lying).ok).toBe(false)

    const wrongType = { ...json, objectType: "triangle" }
    expect(restoreWithAdapter(declarativeAdapter, wrongType).ok).toBe(false)
  })

  it("fails creation for an invalid definition with readable issues", () => {
    const result = createObjectFromDefinition({ schemaVersion: 1 })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues.length).toBeGreaterThan(0)
  })
})

describe("timer behaviors", () => {
  it("supports `every` timers with `while` gates and pauseAware: false", async () => {
    const { makeDefinition, c, v } = await import("./test-helpers")
    const def = makeDefinition({
      parameters: [],
      events: [{ id: "pulse", label: "Pulse" }],
      transitions: [{ from: "a", event: "pulse", to: "a", actions: [{ op: "inc", path: "n" }] }],
      timers: [
        {
          id: "beat",
          event: "pulse",
          every: c(2),
          while: { op: "lt", left: v("n"), right: c(3) },
        },
      ],
      initial: { state: "a", variables: { n: 0 }, running: true },
    })
    const runtime = createRuntime(def)
    runtime.tick(1)
    expect(runtime.getSnapshot().variables.n).toBe(0)
    runtime.tick(1)
    expect(runtime.getSnapshot().variables.n).toBe(1)
    runtime.tick(100)
    // gate closes once n reaches 3
    expect(runtime.getSnapshot().variables.n).toBe(3)

    const paused = createRuntime(
      makeDefinition({
        events: [{ id: "pulse", label: "Pulse" }],
        transitions: [{ from: "a", event: "pulse", to: "a", actions: [{ op: "inc", path: "n" }] }],
        timers: [{ id: "beat", event: "pulse", every: c(1), pauseAware: false }],
        initial: { state: "a", variables: { n: 0 }, running: false },
      }),
    )
    paused.tick(3)
    expect(paused.getSnapshot().variables.n).toBe(3)
    expect(paused.elapsedInState).toBe(0)
  })

  it("aborts a timer storm instead of hanging", async () => {
    const { makeDefinition, c } = await import("./test-helpers")
    const runtime = createRuntime(
      makeDefinition({
        events: [{ id: "spin", label: "Spin" }],
        transitions: [{ from: "a", event: "spin", to: "a" }],
        timers: [{ id: "zero", event: "spin", after: c(0) }],
        initial: { state: "a", variables: { n: 0 }, running: true },
      }),
    )
    const result = runtime.tick(1)
    expect(result.ok).toBe(false)
    expect(runtime.running).toBe(false)
    expect(runtime.lastError).toContain("storm")
  })
})
