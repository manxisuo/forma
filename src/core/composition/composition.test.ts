import { describe, expect, it } from "vitest"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { CompositeRuntime } from "./runtime"
import { validateComposition } from "./validate"

describe("validateComposition", () => {
  it("accepts the vehicle-pedestrian fixture", () => {
    const result = validateComposition(VEHICLE_PEDESTRIAN_COMPOSITION)
    expect(result.ok).toBe(true)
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
    // also make phase an input so direction fails / or self fails first
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
  })

  it("rejects force-state to an undeclared state", () => {
    const bad = structuredClone(VEHICLE_PEDESTRIAN_COMPOSITION)
    bad.connections[0].rules[0].then = { kind: "force-state", state: "purple" }
    const result = validateComposition(bad)
    expect(result.ok).toBe(false)
  })
})

describe("CompositeRuntime vehicle-pedestrian", () => {
  it("forces pedestrian stop while vehicle is green", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const runtime = created.runtime
    const vehicle = runtime.getChild("vehicle")!
    const pedestrian = runtime.getChild("pedestrian")!

    runtime.resumeAll()
    // Drive vehicle into green via forceState for a deterministic test.
    vehicle.forceState("green")
    runtime.tick(0.05)
    expect(pedestrian.currentState).toBe("stop")
    expect(pedestrian.running).toBe(false)

    vehicle.forceState("red")
    runtime.tick(0.05)
    expect(pedestrian.running).toBe(true)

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

  it("round-trips through restore", () => {
    const created = CompositeRuntime.create(VEHICLE_PEDESTRIAN_COMPOSITION)
    if (!created.ok) throw new Error(created.message)
    created.runtime.resumeAll()
    created.runtime.getChild("vehicle")!.forceState("green")
    created.runtime.tick(0.1)
    const snap = created.runtime.getSnapshot()
    created.runtime.dispose()

    const restored = CompositeRuntime.restore(snap, { id: "restored", name: "复原" })
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.runtime.getChild("vehicle")!.currentState).toBe("green")
    expect(restored.runtime.getChild("pedestrian")!.currentState).toBe("stop")
    restored.runtime.dispose()
  })
})
