import { describe, expect, it } from "vitest"
import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { SPRING_DISPLAY_COMPOSITION } from "@/fixtures/composition/spring-display"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { TRAFFIC_VEHICLE_COMPOSITION } from "@/fixtures/composition/traffic-vehicle"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { COMPOSITION_LIMITS } from "./limits"
import { CompositeRuntime } from "./runtime"
import { validateComposition } from "./validate"

function bounceDefinition(definitionId: string): DeclarativeObjectDefinition {
  return {
    schemaVersion: 1,
    definitionId,
    metadata: { name: definitionId, description: `bounce node ${definitionId}` },
    parameters: [],
    variables: [],
    states: [
      { id: "s0", label: "0" },
      { id: "s1", label: "1" },
    ],
    initial: { state: "s0", variables: {}, running: true },
    computed: [],
    events: [{ id: "ping", label: "ping" }],
    transitions: [
      { id: "to-s1", from: "s0", event: "ping", to: "s1" },
      { id: "to-s0", from: "s1", event: "ping", to: "s0" },
    ],
    behaviors: [],
    timers: [],
    presentation: {
      scene: { type: "svg", attrs: { viewBox: "0 0 10 10" }, children: [] },
    },
  }
}

function bounceChild(childId: string) {
  return {
    childId,
    label: childId,
    definition: bounceDefinition(`bounce-${childId}`),
    ports: [
      {
        id: "out",
        name: "changed",
        direction: "output" as const,
        dataType: "event" as const,
        kind: "event" as const,
        bind: { kind: "state-changed" as const },
      },
      {
        id: "in",
        name: "ping",
        direction: "input" as const,
        dataType: "event" as const,
        kind: "event" as const,
        bind: { kind: "accept-event" as const, event: "ping" },
      },
    ],
  }
}

describe("validateComposition", () => {
  it("accepts the vehicle-pedestrian fixture", () => {
    const result = validateComposition(VEHICLE_PEDESTRIAN_COMPOSITION)
    expect(result.ok).toBe(true)
  })

  it("accepts data, event, and temperature-control fixtures", () => {
    expect(validateComposition(SPRING_DISPLAY_COMPOSITION).ok).toBe(true)
    expect(validateComposition(TRAFFIC_VEHICLE_COMPOSITION).ok).toBe(true)
    expect(validateComposition(TEMPERATURE_CONTROL_COMPOSITION).ok).toBe(true)
  })

  it("temperature-control turns the fan on and off with hysteresis", () => {
    const created = CompositeRuntime.create(TEMPERATURE_CONTROL_COMPOSITION)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const runtime = created.runtime
    runtime.resumeAll()
    runtime.getChild("sensor")!.setParameter("temperature", 32)
    for (let i = 0; i < 20; i++) runtime.tick(0.25)
    expect(runtime.getChild("fan")!.currentState).toBe("on")
    runtime.getChild("sensor")!.setParameter("temperature", 24)
    for (let i = 0; i < 20; i++) runtime.tick(0.25)
    expect(runtime.getChild("fan")!.currentState).toBe("off")
    runtime.dispose()
  })

  it("rejects unknown child references", () => {
    const bad = structuredClone(VEHICLE_PEDESTRIAN_COMPOSITION)
    bad.connections[0].from.childId = "nope"
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
    expect(result.issues.some((i) => i.path.includes("from.childId"))).toBe(true)
  })

  it("rejects self-connections", () => {
    const bad = structuredClone(VEHICLE_PEDESTRIAN_COMPOSITION)
    bad.connections[0].to.childId = "vehicle"
    bad.connections[0].to.portId = "phase"
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
  })

  it("rejects force-state to an undeclared state", () => {
    const bad = structuredClone(VEHICLE_PEDESTRIAN_COMPOSITION)
    bad.connections[0].rules![0].then = { kind: "force-state", state: "purple" }
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
  })

  it("rejects data type mismatches", () => {
    const bad = structuredClone(SPRING_DISPLAY_COMPOSITION)
    bad.children[1].ports[0].dataType = "string"
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
  })

  it("rejects cross-kind connections", () => {
    const dataToEvent = structuredClone(SPRING_DISPLAY_COMPOSITION)
    dataToEvent.connections[0].type = "event"
    expect(validateComposition(dataToEvent).ok).toBe(false)

    const eventToData = structuredClone(TRAFFIC_VEHICLE_COMPOSITION)
    eventToData.connections[0].type = "data"
    expect(validateComposition(eventToData).ok).toBe(false)

    const eventToControl = structuredClone(TRAFFIC_VEHICLE_COMPOSITION)
    eventToControl.connections[0].type = "control"
    eventToControl.connections[0].rules = [
      { when: { equals: "green" }, then: { kind: "force-state", state: "idle" } },
    ]
    delete eventToControl.connections[0].eventMap
    expect(validateComposition(eventToControl).ok).toBe(false)

    const dataToControl = structuredClone(SPRING_DISPLAY_COMPOSITION)
    dataToControl.connections[0].type = "control"
    dataToControl.connections[0].rules = [
      { when: { equals: 0 }, then: { kind: "set-running", running: false } },
    ]
    expect(validateComposition(dataToControl).ok).toBe(false)
  })

  it("rejects reverse port directions", () => {
    const bad = structuredClone(SPRING_DISPLAY_COMPOSITION)
    const from = bad.connections[0].from
    bad.connections[0].from = bad.connections[0].to
    bad.connections[0].to = from
    expect(validateComposition(bad).ok).toBe(false)
  })
})

describe("CompositeRuntime vehicle-pedestrian (control)", () => {
  it("forces pedestrian stop while vehicle is green", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const runtime = created.runtime
    const vehicle = runtime.getChild("vehicle")!
    const pedestrian = runtime.getChild("pedestrian")!

    runtime.resumeAll()
    vehicle.forceState("green")
    runtime.tick(0.05)
    expect(pedestrian.currentState).toBe("stop")
    expect(pedestrian.running).toBe(false)
    expect(runtime.getControlMode("pedestrian")).toBe("externally-controlled")

    vehicle.forceState("red")
    runtime.tick(0.05)
    expect(pedestrian.running).toBe(true)
    expect(runtime.getControlMode("pedestrian")).toBe("autonomous")

    runtime.dispose()
  })

  it("does not spam logs when source is unchanged", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    const runtime = created.runtime
    runtime.resumeAll()
    runtime.getChild("vehicle")!.forceState("green")
    runtime.tick(0.05)
    const afterFirst = runtime.propagationLog().length
    for (let i = 0; i < 20; i++) runtime.tick(0.05)
    expect(runtime.propagationLog().length).toBe(afterFirst)
    runtime.dispose()
  })

  it("keeps pedestrian stopped on yellow", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    const runtime = created.runtime
    runtime.resumeAll()
    runtime.getChild("vehicle")!.forceState("yellow")
    runtime.tick(0.05)
    expect(runtime.getChild("pedestrian")!.currentState).toBe("stop")
    expect(runtime.getChild("pedestrian")!.running).toBe(false)
    runtime.dispose()
  })

  it("pauseAll freezes both children", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    const runtime = created.runtime
    runtime.resumeAll()
    runtime.getChild("vehicle")!.forceState("red")
    runtime.tick(0.05)
    runtime.pauseAll()
    expect(runtime.isRunning).toBe(false)
    expect(runtime.getChild("vehicle")!.running).toBe(false)
    expect(runtime.getChild("pedestrian")!.running).toBe(false)
    runtime.dispose()
  })

  it("isolates two composite instances", () => {
    const a = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION, { id: "a" })
    const b = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION, { id: "b" })
    if (!a.ok || !b.ok) throw new Error("create failed")
    a.runtime.resumeAll()
    a.runtime.getChild("vehicle")!.forceState("green")
    a.runtime.tick(0.05)
    expect(b.runtime.getChild("vehicle")!.currentState).toBe("red")
    expect(b.runtime.getChild("pedestrian")!.currentState).toBe("stop")
    a.runtime.dispose()
    b.runtime.dispose()
  })

  it("round-trips through restore and rebuilds control ownership", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    created.runtime.resumeAll()
    created.runtime.getChild("vehicle")!.forceState("green")
    created.runtime.tick(0.1)
    expect(created.runtime.getControlMode("pedestrian")).toBe("externally-controlled")
    expect(created.runtime.getControlOwner("pedestrian", "hold")).toBe("vehicle-holds-pedestrian")
    const snap = created.runtime.getSnapshot()
    created.runtime.dispose()

    const restored = CompositeRuntime.restore(snap, { id: "restored", name: "复原" })
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.runtime.isRunning).toBe(false)
    expect(restored.runtime.getChild("vehicle")!.currentState).toBe("green")
    expect(restored.runtime.getChild("pedestrian")!.currentState).toBe("stop")
    expect(restored.runtime.getControlMode("pedestrian")).toBe("externally-controlled")
    expect(restored.runtime.getControlOwner("pedestrian", "hold")).toBe("vehicle-holds-pedestrian")
    expect(restored.runtime.propagationLog().length).toBe(0)

    restored.runtime.resumeAll()
    restored.runtime.getChild("vehicle")!.forceState("red")
    restored.runtime.tick(0.05)
    expect(restored.runtime.getControlMode("pedestrian")).toBe("autonomous")
    expect(restored.runtime.getChild("pedestrian")!.running).toBe(true)
    restored.runtime.dispose()
  })

  it("does not bump version while paused", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    created.runtime.resumeAll()
    created.runtime.pauseAll()
    const version = created.runtime.version
    for (let i = 0; i < 30; i++) created.runtime.tick(1 / 30)
    expect(created.runtime.version).toBe(version)
    created.runtime.dispose()
  })

  it("notifyExternalChange propagates while paused", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    created.runtime.pauseAll()
    const version = created.runtime.version
    created.runtime.getChild("vehicle")!.forceState("green")
    created.runtime.notifyExternalChange()
    expect(created.runtime.version).toBeGreaterThan(version)
    expect(created.runtime.getChild("pedestrian")!.currentState).toBe("stop")
    expect(created.runtime.getControlMode("pedestrian")).toBe("externally-controlled")
    created.runtime.dispose()
  })

  it("dispose is idempotent and stops propagation", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    created.runtime.dispose()
    created.runtime.dispose()
    created.runtime.tick(0.1)
    expect(created.runtime.isDisposed).toBe(true)
  })
})

describe("CompositeRuntime spring-display (data)", () => {
  it("syncs oscillator position into display value", () => {
    const created = CompositeRuntime.create(SPRING_DISPLAY_COMPOSITION)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const runtime = created.runtime
    runtime.resumeAll()
    runtime.tick(0.5)
    const position = runtime.getChild("oscillator")!.getEnv().position as number
    const value = runtime.getChild("display")!.getSnapshot().variables.value as number
    expect(value).toBeCloseTo(position, 5)
    runtime.pauseAll()
    const frozen = runtime.getChild("display")!.getSnapshot().variables.value as number
    runtime.tick(0.5)
    expect(runtime.getChild("display")!.getSnapshot().variables.value).toBe(frozen)
    runtime.dispose()
  })
})

describe("CompositeRuntime traffic-vehicle (event)", () => {
  it("maps traffic state changes onto vehicle events", () => {
    const created = CompositeRuntime.create(TRAFFIC_VEHICLE_COMPOSITION)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const runtime = created.runtime
    runtime.resumeAll()
    const traffic = runtime.getChild("traffic")!
    const vehicle = runtime.getChild("vehicle")!

    traffic.forceState("green")
    runtime.tick(0.05)
    expect(vehicle.currentState).toBe("moving")

    traffic.forceState("yellow")
    runtime.tick(0.05)
    expect(vehicle.currentState).toBe("braking")

    traffic.forceState("red")
    runtime.tick(0.05)
    expect(vehicle.currentState).toBe("idle")

    const eventLogs = runtime.propagationLog().filter((e) => e.type === "event")
    expect(eventLogs.length).toBeGreaterThanOrEqual(3)
    runtime.dispose()
  })
})

describe("event propagation guards", () => {
  it("completes a normal A→B→C event chain", () => {
    const definition: CompositeObjectDefinition = {
      schemaVersion: 1,
      compositionId: "event-chain",
      metadata: { name: "chain" },
      children: [bounceChild("a"), bounceChild("b"), bounceChild("c")],
      connections: [
        {
          id: "a-b",
          type: "event",
          from: { childId: "a", portId: "out" },
          to: { childId: "b", portId: "in" },
        },
        {
          id: "b-c",
          type: "event",
          from: { childId: "b", portId: "out" },
          to: { childId: "c", portId: "in" },
        },
      ],
    }
    const created = CompositeRuntime.create(definition)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    created.runtime.resumeAll()
    created.runtime.getChild("a")!.forceState("s1")
    created.runtime.tick(0.01)
    expect(created.runtime.getChild("b")!.currentState).toBe("s1")
    expect(created.runtime.getChild("c")!.currentState).toBe("s1")
    expect(created.runtime.propagationLog().some((e) => e.message.includes("event cycle"))).toBe(
      false,
    )
    created.runtime.dispose()
  })

  it("detects an A→B→C→A event cycle", () => {
    const definition: CompositeObjectDefinition = {
      schemaVersion: 1,
      compositionId: "event-cycle",
      metadata: { name: "cycle" },
      children: [bounceChild("a"), bounceChild("b"), bounceChild("c")],
      connections: [
        {
          id: "a-b",
          type: "event",
          from: { childId: "a", portId: "out" },
          to: { childId: "b", portId: "in" },
        },
        {
          id: "b-c",
          type: "event",
          from: { childId: "b", portId: "out" },
          to: { childId: "c", portId: "in" },
        },
        {
          id: "c-a",
          type: "event",
          from: { childId: "c", portId: "out" },
          to: { childId: "a", portId: "in" },
        },
      ],
    }
    const created = CompositeRuntime.create(definition)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    created.runtime.resumeAll()
    created.runtime.getChild("a")!.forceState("s1")
    created.runtime.tick(0.01)
    const guards = created.runtime
      .propagationLog()
      .filter((e) => e.action === "event-guard" || e.message.includes("cycle"))
    expect(guards.length).toBeGreaterThan(0)
    created.runtime.dispose()
  })

  it("keeps independent event cascades isolated", () => {
    const definition: CompositeObjectDefinition = {
      schemaVersion: 1,
      compositionId: "event-independent",
      metadata: { name: "independent" },
      children: [bounceChild("a"), bounceChild("b"), bounceChild("c"), bounceChild("d")],
      connections: [
        {
          id: "a-b",
          type: "event",
          from: { childId: "a", portId: "out" },
          to: { childId: "b", portId: "in" },
        },
        {
          id: "c-d",
          type: "event",
          from: { childId: "c", portId: "out" },
          to: { childId: "d", portId: "in" },
        },
      ],
    }
    const created = CompositeRuntime.create(definition)
    if (!created.ok) throw new Error(created.message)
    created.runtime.resumeAll()
    created.runtime.getChild("a")!.forceState("s1")
    created.runtime.getChild("c")!.forceState("s1")
    created.runtime.tick(0.01)
    expect(created.runtime.getChild("b")!.currentState).toBe("s1")
    expect(created.runtime.getChild("d")!.currentState).toBe("s1")
    expect(created.runtime.propagationLog().some((e) => e.message.includes("cycle"))).toBe(false)
    created.runtime.dispose()
  })

  it("exposes event budget limits", () => {
    expect(COMPOSITION_LIMITS.maxEventDepth).toBeGreaterThan(0)
    expect(COMPOSITION_LIMITS.maxEventProcessed).toBeGreaterThan(0)
    expect(COMPOSITION_LIMITS.maxEventConnectionVisits).toBeGreaterThan(0)
  })
})
