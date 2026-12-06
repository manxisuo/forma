import { describe, expect, it } from "vitest"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import { CompositeRuntime } from "@/core/composition/runtime"
import { CandidateRuntimeSession } from "./candidate-session"

function snapshotFrom(definition: typeof TEMPERATURE_CONTROL_COMPOSITION) {
  const created = CompositeRuntime.create(definition, { startRunning: false })
  expect(created.ok).toBe(true)
  if (!created.ok) throw new Error(created.message)
  const snap = created.runtime.getSnapshot()
  created.runtime.dispose()
  return snap
}

describe("CandidateRuntimeSession", () => {
  it("creates a ready session from a snapshot and supports lifecycle", () => {
    const snap = snapshotFrom(TEMPERATURE_CONTROL_COMPOSITION)
    const created = CandidateRuntimeSession.create(snap, { id: "cand-temp", name: "温控预览" })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const session = created.session
    expect(session.status).toBe("ready")
    expect(session.isDisposed).toBe(false)
    expect(session.getRuntime().isRunning).toBe(false)

    session.resume()
    expect(session.status).toBe("running")
    expect(session.getRuntime().isRunning).toBe(true)

    session.pause()
    expect(session.status).toBe("paused")
    expect(session.getRuntime().isRunning).toBe(false)

    session.reset()
    expect(session.status).toBe("ready")
    expect(session.getSnapshot().time).toBe(0)

    session.dispose()
    expect(session.status).toBe("disposed")
    expect(session.isDisposed).toBe(true)
    session.dispose() // idempotent
    expect(() => session.resume()).toThrow(/disposed/)
    expect(() => session.getSnapshot()).toThrow(/disposed/)
  })

  it("propagates sensor → thermostat → fan through the live candidate runtime", () => {
    const snap = snapshotFrom(TEMPERATURE_CONTROL_COMPOSITION)
    const created = CandidateRuntimeSession.create(snap, { id: "cand-fan" })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const session = created.session
    const runtime = session.getRuntime()
    const sensor = runtime.getChild("sensor")
    const fan = runtime.getChild("fan")
    expect(sensor && fan).toBeTruthy()

    sensor!.setParameter("temperature", 32)
    session.notifyExternalChange()
    session.resume()
    session.tickSteps(20)
    expect(fan!.getSnapshot().currentState).toBe("on")

    sensor!.setParameter("temperature", 24)
    session.notifyExternalChange()
    session.tickSteps(20)
    expect(fan!.getSnapshot().currentState).toBe("off")

    const live = session.getSnapshot()
    expect(live.childStates.sensor.parameters.temperature).toBe(24)
    session.dispose()
  })

  it("isolates two candidate sessions (clock, state, control)", () => {
    const snapA = snapshotFrom(TEMPERATURE_CONTROL_COMPOSITION)
    const snapB = snapshotFrom(VEHICLE_PEDESTRIAN_COMPOSITION)
    const a = CandidateRuntimeSession.create(snapA, { id: "session-a" })
    const b = CandidateRuntimeSession.create(snapB, { id: "session-b" })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return

    a.session.getRuntime().getChild("sensor")!.setParameter("temperature", 40)
    a.session.notifyExternalChange()
    a.session.resume()
    a.session.tickSteps(15)

    expect(a.session.getRuntime().getChild("fan")!.getSnapshot().currentState).toBe("on")
    expect(b.session.getRuntime().isRunning).toBe(false)
    expect(b.session.getRuntime().childIds()).toContain("vehicle")
    expect(b.session.getRuntime().getChild("sensor")).toBeUndefined()

    a.session.dispose()
    expect(b.session.status).toBe("ready")
    b.session.resume()
    expect(b.session.status).toBe("running")
    b.session.dispose()
  })

  it("survives confirm-style snapshot handoff into a formal restore", () => {
    const snap = snapshotFrom(TEMPERATURE_CONTROL_COMPOSITION)
    const created = CandidateRuntimeSession.create(snap, { id: "cand-handoff" })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const session = created.session
    session.getRuntime().getChild("sensor")!.setParameter("temperature", 33)
    session.notifyExternalChange()
    session.resume()
    session.tickSteps(20)
    expect(session.getRuntime().getChild("fan")!.getSnapshot().currentState).toBe("on")

    const handoff = session.getSnapshot()
    session.dispose()

    const formal = CompositeRuntime.restore(handoff, { id: "formal", name: "正式" })
    expect(formal.ok).toBe(true)
    if (!formal.ok) return
    expect(formal.runtime.getChild("sensor")!.getSnapshot().parameters.temperature).toBe(33)
    expect(formal.runtime.getChild("fan")!.getSnapshot().currentState).toBe("on")
    // Restore always starts composition paused.
    expect(formal.runtime.isRunning).toBe(false)
    formal.runtime.dispose()
  })
})
