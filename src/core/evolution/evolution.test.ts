import { describe, expect, it } from "vitest"
import { createObjectFromDefinition } from "@/core/declarative/factory"
import { DeclarativeObjectRuntime } from "@/core/declarative/runtime"
import type { DeclarativeState } from "@/core/declarative/types"
import { createObjectFromBlueprint } from "@/core/object/factory"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { buildEvolutionCapabilityCatalog } from "./catalog"
import { diffSnapshots } from "./diff"
import { buildEvolutionCandidate, captureSnapshot, restoreFromSnapshot } from "./engine"
import {
  appendRevision,
  createHistory,
  HISTORY_CAP,
  ObjectHistoryStore,
  refreshSnapshot,
} from "./history"
import { validateEvolutionPatch } from "./validate"
import type { EvolutionOp, EvolvableObject, ObjectEvolutionPatch } from "./types"

function trafficLight(running = true): EvolvableObject {
  const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
  if (!created.ok) throw new Error(created.message)
  return {
    id: created.id,
    objectType: "declarative",
    name: created.name,
    revision: 1,
    state: { ...created.state, running },
  }
}

function patchFor(
  object: EvolvableObject,
  ops: EvolutionOp[],
  extra: Partial<ObjectEvolutionPatch> = {},
): ObjectEvolutionPatch {
  return {
    schemaVersion: 1,
    objectId: object.id,
    baseRevision: object.revision,
    summary: "test patch",
    ops,
    ...extra,
  }
}

function spring(): EvolvableObject {
  const created = createObjectFromBlueprint({
    schemaVersion: 1,
    objectType: "spring-oscillator",
    name: "弹簧",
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

function expectOk<T extends { ok: boolean }>(value: T): Extract<T, { ok: true }> {
  if (!value.ok) throw new Error(JSON.stringify(value))
  return value as Extract<T, { ok: true }>
}

describe("evolution patch structure", () => {
  const base = { schemaVersion: 1, objectId: "obj-abc12345", baseRevision: 1, summary: "x" }

  it("accepts a well-formed patch", () => {
    const result = validateEvolutionPatch({
      ...base,
      ops: [{ op: "set-parameter", key: "greenDuration", value: 30 }],
    })
    expect(result.ok).toBe(true)
  })

  it("rejects unknown ops, unknown fields and missing fields", () => {
    const unknownOp = validateEvolutionPatch({ ...base, ops: [{ op: "explode" }] })
    expect(unknownOp.ok).toBe(false)
    const unknownField = validateEvolutionPatch({
      ...base,
      ops: [{ op: "set-parameter", key: "a", value: 1, extra: true }],
    })
    expect(unknownField.ok && "ok").toBe(false)
    if (!unknownField.ok) expect(unknownField.message).toContain("unknown_field")
    const missing = validateEvolutionPatch({ ...base, ops: [{ op: "remove-state" }] })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.message).toContain("patch.ops[0].id")
  })

  it("rejects bad envelopes", () => {
    expect(validateEvolutionPatch(null).ok).toBe(false)
    expect(validateEvolutionPatch({ ...base, ops: [] }).ok).toBe(false)
    expect(
      validateEvolutionPatch({ ...base, baseRevision: 0, ops: [{ op: "remove-state", id: "a" }] })
        .ok,
    ).toBe(false)
    expect(
      validateEvolutionPatch({ ...base, schemaVersion: 2, ops: [{ op: "remove-state", id: "a" }] })
        .ok,
    ).toBe(false)
    const tooMany = Array.from({ length: 41 }, () => ({ op: "remove-state", id: "a" }))
    expect(validateEvolutionPatch({ ...base, ops: tooMany }).ok).toBe(false)
  })
})

describe("declarative evolution (traffic light)", () => {
  it("changes only the green duration and leaves the live object untouched", () => {
    const object = trafficLight()
    const before = JSON.stringify(object.state)
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [{ op: "set-parameter", key: "greenDuration", value: 30 }]),
      ),
    )
    expect(JSON.stringify(object.state)).toBe(before)

    const next = build.candidateState as DeclarativeState
    expect(next.parameters.greenDuration).toBe(30)
    expect(next.parameters.redDuration).toBe(25)
    expect(next.definition).toEqual((object.state as DeclarativeState).definition)
    // set-parameter only: a plain value change keeps the traffic light running
    expect(next.running).toBe(true)
    expect(next.currentState).toBe("red")

    const sections = Object.fromEntries(build.diff.sections.map((s) => [s.id, s.entries]))
    expect(sections.parameters).toHaveLength(1)
    expect(sections.parameters[0]).toMatchObject({
      kind: "modified",
      id: "greenDuration",
      before: "20 s",
      after: "30 s",
    })
    for (const id of [
      "states",
      "events",
      "transitions",
      "computed",
      "behaviors",
      "timers",
      "presentation",
    ]) {
      expect(sections[id]).toEqual([])
    }
    expect(build.diff.changeCount).toBe(1)
    expect(build.diff.summary[0]).toContain("20 s → 30 s")
  })

  it("rejects out-of-range and unknown parameters with a precise path", () => {
    const object = trafficLight()
    const tooBig = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-parameter", key: "greenDuration", value: 90 }]),
    )
    expect(tooBig.ok).toBe(false)
    if (!tooBig.ok) {
      expect(tooBig.stage).toBe("apply")
      expect(tooBig.issues[0].path).toBe("patch.ops[0].value")
    }
    const unknown = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-parameter", key: "nope", value: 1 }]),
    )
    expect(unknown.ok).toBe(false)
  })

  it("rejects a stale patch with a revision conflict", () => {
    const object = { ...trafficLight(), revision: 2 }
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-parameter", key: "greenDuration", value: 30 }], {
        baseRevision: 1,
      }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.stage).toBe("conflict")
      expect(result.message).toContain("revision 2")
    }
  })

  it("rejects missing targets and mismatched object ids", () => {
    const object = trafficLight()
    const patch = patchFor(object, [{ op: "set-parameter", key: "greenDuration", value: 30 }])
    const missing = buildEvolutionCandidate(undefined, patch)
    expect(!missing.ok && missing.stage).toBe("target")
    const other = buildEvolutionCandidate({ ...object, id: "obj-other999" }, patch)
    expect(!other.ok && other.stage).toBe("target")
  })

  it("adds a state with its event and transitions, pauses, and keeps the current state", () => {
    const object = trafficLight()
    const ops: EvolutionOp[] = [
      { op: "add-state", state: { id: "flash", label: "闪烁" } },
      { op: "add-event", event: { id: "alarm", label: "告警" } },
      {
        op: "add-transition",
        transition: { id: "any-flash", from: "red", event: "alarm", to: "flash" },
      },
      {
        op: "add-transition",
        transition: { id: "flash-red", from: "flash", event: "alarm", to: "red" },
      },
      { op: "add-behavior", behavior: { id: "alarm", label: "告警", event: "alarm" } },
    ]
    const build = expectOk(buildEvolutionCandidate(object, patchFor(object, ops)))
    const next = build.candidateState as DeclarativeState
    expect(next.definition.states.map((s) => s.id)).toContain("flash")
    expect(next.running).toBe(false)
    expect(next.currentState).toBe("red")

    const byId = Object.fromEntries(build.diff.sections.map((s) => [s.id, s.entries]))
    expect(byId.states.map((e) => [e.kind, e.id])).toEqual([["added", "flash"]])
    expect(byId.events.map((e) => e.id)).toEqual(["alarm"])
    expect(byId.transitions.map((e) => e.id)).toEqual(["any-flash", "flash-red"])
    expect(byId.behaviors.map((e) => e.id)).toEqual(["alarm"])
    expect(byId.parameters).toEqual([])

    // the candidate really runs: dispatch the new event on a fresh runtime
    const runtime = expectOk(DeclarativeObjectRuntime.restore(next))
    expect(runtime.runtime.dispatch("alarm").handled).toBe(true)
    expect(runtime.runtime.currentState).toBe("flash")
  })

  it("refuses to remove a state that transitions still use, and names them", () => {
    const object = trafficLight()
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "remove-state", id: "yellow" }]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain("green-to-yellow")
      expect(result.message).toContain("yellow-to-red")
    }
  })

  it("removes a state once its transitions are rewired, falling back when it was current", () => {
    const object = trafficLight()
    const live = object.state as DeclarativeState
    const onYellow: EvolvableObject = {
      ...object,
      state: { ...live, currentState: "yellow", elapsedInState: 1.5 },
    }
    const ops: EvolutionOp[] = [
      { op: "remove-transition", id: "green-to-yellow" },
      { op: "remove-transition", id: "yellow-to-red" },
      {
        op: "add-transition",
        transition: { id: "green-to-red", from: "green", event: "advance", to: "red" },
      },
      { op: "remove-state", id: "yellow" },
    ]
    // Expressions compare state ids as plain strings, so removing a state is allowed once
    // no transition uses it; the object falls back to initial.state if it sat in that state.
    const build = expectOk(buildEvolutionCandidate(onYellow, patchFor(onYellow, ops)))
    const next = build.candidateState as DeclarativeState
    expect(next.definition.states.map((s) => s.id)).toEqual(["red", "green"])
    expect(next.currentState).toBe("red") // yellow vanished -> initial.state
    expect(next.elapsedInState).toBe(0)
    expect(next.history.every((h) => h.from !== "yellow" && h.to !== "yellow")).toBe(true)
  })

  it("refuses to remove a computed value that another expression reads", () => {
    const object = trafficLight()
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "remove-computed", key: "duration" }]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.stage).toBe("apply")
  })

  it("refuses to remove an event that is still used", () => {
    const object = trafficLight()
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "remove-event", id: "advance" }]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain("still used")
  })

  it("is atomic: a failing later op leaves no partial effect", () => {
    const object = trafficLight()
    const before = JSON.stringify(object.state)
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [
        { op: "set-parameter", key: "greenDuration", value: 30 },
        { op: "update-transition", id: "does-not-exist", patch: { to: "red" } },
      ]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues[0].path).toBe("patch.ops[1].id")
    expect(JSON.stringify(object.state)).toBe(before)
  })

  it("updates a scene binding and reports it as a presentation change", () => {
    const object = trafficLight()
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [
          {
            op: "update-scene-node",
            path: [3],
            patch: { bindings: { fill: { op: "const", value: "#00ff00" } } },
          },
        ]),
      ),
    )
    const presentation = build.diff.sections.find((s) => s.id === "presentation")
    expect(presentation?.entries).toHaveLength(1)
    expect(presentation?.entries[0].details.join(" ")).toContain("绑定 fill 改变")
  })

  it("adds and removes scene nodes, tracking node counts", () => {
    const object = trafficLight()
    const added = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [
          {
            op: "add-scene-node",
            parentPath: [],
            node: { type: "circle", attrs: { cx: 20, cy: 20, r: 6, fill: "#fff" } },
          },
        ]),
      ),
    )
    const nodeCount = added.diff.sections
      .find((s) => s.id === "presentation")
      ?.entries.find((e) => e.id === "node-count")
    expect(nodeCount).toMatchObject({ before: "7", after: "8" })

    const removed = expectOk(
      buildEvolutionCandidate(object, patchFor(object, [{ op: "remove-scene-node", path: [1] }])),
    )
    expect(
      removed.diff.sections
        .find((s) => s.id === "presentation")
        ?.entries.some((e) => e.kind === "removed"),
    ).toBe(true)

    const root = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "remove-scene-node", path: [] }]),
    )
    expect(root.ok).toBe(false)
  })

  it("adds a computed value and a timer through ops (blink shape)", () => {
    const object = trafficLight()
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [
          {
            op: "add-computed",
            computed: {
              key: "blinkOn",
              type: "boolean",
              expr: {
                op: "lt",
                left: {
                  op: "mod",
                  args: [
                    { op: "var", name: "elapsedInState" },
                    { op: "const", value: 1 },
                  ],
                },
                right: { op: "const", value: 0.5 },
              },
            },
          },
          { op: "add-event", event: { id: "tick", label: "节拍" } },
          {
            op: "add-timer",
            timer: { id: "beat", event: "tick", every: { op: "const", value: 1 } },
          },
        ]),
      ),
    )
    const byId = Object.fromEntries(build.diff.sections.map((s) => [s.id, s.entries]))
    expect(byId.computed[0]).toMatchObject({ kind: "added", id: "blinkOn" })
    expect(byId.timers[0]).toMatchObject({ kind: "added", id: "beat" })
  })

  it("update-parameter widens a range, and parameters can be added and removed", () => {
    const object = trafficLight()
    const ops: EvolutionOp[] = [
      { op: "update-parameter", key: "greenDuration", patch: { max: 90 } },
      { op: "set-parameter", key: "greenDuration", value: 80 },
      {
        op: "add-parameter",
        parameter: {
          key: "blinkSeconds",
          type: "number",
          label: "闪烁秒数",
          default: 3,
          min: 1,
          max: 10,
          writable: true,
        },
      },
    ]
    const build = expectOk(buildEvolutionCandidate(object, patchFor(object, ops)))
    const next = build.candidateState as DeclarativeState
    expect(next.parameters.greenDuration).toBe(80)
    expect(next.parameters.blinkSeconds).toBe(3)
    const params = build.diff.sections.find((s) => s.id === "parameters")?.entries ?? []
    expect(params.map((e) => [e.kind, e.id])).toEqual([
      ["added", "blinkSeconds"],
      ["modified", "greenDuration"],
    ])
    expect(params[1].details).toContain("max: 60 → 90")

    // yellowDuration is still read by `duration`, so removing it must fail validation
    const stillUsed = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "remove-parameter", key: "yellowDuration" }]),
    )
    expect(stillUsed.ok).toBe(false)
  })

  it("rejects set-property on a declarative object as unsupported", () => {
    const object = trafficLight()
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-property", key: "greenDuration", value: 30 }]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.stage).toBe("unsupported")
  })
})

describe("builtin evolution", () => {
  it("evolves spring mass through the adapter and keeps simulation state", () => {
    const object = spring()
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [{ op: "set-property", key: "mass", value: 3 }]),
      ),
    )
    const state = build.candidateState as { params: { mass: number; k: number }; x: number }
    const old = object.state as { params: { mass: number; k: number }; x: number }
    expect(state.params.mass).toBe(3)
    expect(state.params.k).toBe(old.params.k)
    expect(state.x).toBe(old.x)
    expect(old.params.mass).toBe(1)
    expect(build.diff.sections).toHaveLength(1)
    expect(build.diff.sections[0].entries[0]).toMatchObject({
      id: "mass",
      before: "1 kg",
      after: "3 kg",
    })
  })

  it("keeps adapter limits: out-of-range mass is rejected", () => {
    const object = spring()
    const result = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-property", key: "mass", value: 50 }]),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.stage).toBe("apply")
  })

  it("rejects non-evolvable properties and declarative ops on builtins as unsupported", () => {
    const object = spring()
    const readonly = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "set-property", key: "x", value: 1 }]),
    )
    expect(!readonly.ok && readonly.stage).toBe("unsupported")
    const structural = buildEvolutionCandidate(
      object,
      patchFor(object, [{ op: "add-state", state: { id: "a", label: "a" } }]),
    )
    expect(!structural.ok && structural.stage).toBe("unsupported")
  })

  it("evolves triangle showHelpers and refuses everything on tcp", () => {
    const created = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: "triangle",
      name: "t",
      parameters: { shape: "equilateral", side: 200 },
    })
    if (!created.ok) throw new Error(created.message)
    const triangle: EvolvableObject = {
      id: created.id,
      objectType: "triangle",
      name: "t",
      revision: 1,
      state: created.state,
    }
    const on = expectOk(
      buildEvolutionCandidate(
        triangle,
        patchFor(triangle, [{ op: "set-property", key: "showHelpers", value: true }]),
      ),
    )
    expect((on.candidateState as { showHelpers: boolean }).showHelpers).toBe(true)

    const tcpCreated = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: "tcp-state-machine",
      name: "tcp",
      parameters: { scenario: "client-handshake" },
    })
    if (!tcpCreated.ok) throw new Error(tcpCreated.message)
    const tcp: EvolvableObject = {
      id: tcpCreated.id,
      objectType: "tcp-state-machine",
      name: "tcp",
      revision: 1,
      state: tcpCreated.state,
    }
    const result = buildEvolutionCandidate(
      tcp,
      patchFor(tcp, [{ op: "add-state", state: { id: "x", label: "x" } }]),
    )
    expect(!result.ok && result.stage).toBe("unsupported")
    const prop = buildEvolutionCandidate(
      tcp,
      patchFor(tcp, [{ op: "set-property", key: "state", value: "x" }]),
    )
    expect(!prop.ok && prop.stage).toBe("unsupported")
  })
})

describe("snapshots, restore and diff", () => {
  it("restores a declarative snapshot: definition + parameters back, runtime position kept", () => {
    const object = trafficLight()
    const original = captureSnapshot(object)
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [
          { op: "set-parameter", key: "greenDuration", value: 30 },
          { op: "add-state", state: { id: "flash", label: "闪烁" } },
        ]),
      ),
    )
    const evolved: EvolvableObject = {
      ...object,
      revision: 2,
      state: {
        ...(build.candidateState as DeclarativeState),
        time: 12.5,
        currentState: "green",
        elapsedInState: 2,
      },
    }
    const restored = expectOk(restoreFromSnapshot(evolved, original))
    const state = restored.state as DeclarativeState
    expect(state.parameters.greenDuration).toBe(20)
    expect(state.definition.states.map((s) => s.id)).toEqual(["red", "green", "yellow"])
    expect(state.time).toBe(12.5)
    expect(state.currentState).toBe("green")
    expect(state.elapsedInState).toBe(2)
    expect(state.running).toBe(false) // definition changed back -> paused
  })

  it("rejects a tampered snapshot through the full validate path", () => {
    const object = trafficLight()
    const snapshot = captureSnapshot(object)
    if (snapshot.kind !== "declarative") throw new Error("kind")
    const broken = structuredClone(snapshot)
    broken.definition.initial.state = "nowhere"
    expect(restoreFromSnapshot(object, broken).ok).toBe(false)
  })

  it("restores builtin snapshots", () => {
    const object = spring()
    const original = captureSnapshot(object)
    const build = expectOk(
      buildEvolutionCandidate(
        object,
        patchFor(object, [{ op: "set-property", key: "k", value: 20 }]),
      ),
    )
    const evolved = { ...object, revision: 2, state: build.candidateState }
    const restored = expectOk(restoreFromSnapshot(evolved, original))
    expect((restored.state as { params: { k: number } }).params.k).toBe(8)
  })

  it("diff of identical snapshots is empty", () => {
    const object = trafficLight()
    const diff = diffSnapshots(captureSnapshot(object), captureSnapshot(object))
    expect(diff.changeCount).toBe(0)
    expect(diff.summary).toEqual([])
    expect(diff.sections).toHaveLength(8)
  })
})

describe("history", () => {
  const snap = (value: number) => ({
    kind: "builtin" as const,
    objectType: "spring-oscillator",
    properties: { mass: value },
  })
  const rec = (revision: number, parent: number | null) => ({
    objectId: "obj-h",
    revision,
    parentRevision: parent,
    summary: `r${revision}`,
    source: "manual-patch" as const,
    snapshot: snap(revision),
    createdAt: "2026-01-01T00:00:00Z",
  })

  it("tracks undo / redo stacks and clears redo on a new evolution", () => {
    let h = createHistory({ ...rec(1, null), source: "create" })
    h = appendRevision(h, rec(2, 1), "evolve", 1)
    expect(h.undoStack).toEqual([1])
    h = appendRevision(h, rec(3, 2), "undo", 2)
    expect([h.undoStack, h.redoStack]).toEqual([[], [2]])
    h = appendRevision(h, rec(4, 3), "redo", 3)
    expect([h.undoStack, h.redoStack]).toEqual([[3], []])
    h = appendRevision(h, rec(5, 4), "undo", 4)
    h = appendRevision(h, rec(6, 5), "evolve", 5)
    expect(h.redoStack).toEqual([])
  })

  it("caps records and drops stack entries that fell out", () => {
    let h = createHistory({ ...rec(1, null), source: "create" })
    for (let revision = 2; revision <= HISTORY_CAP + 5; revision += 1) {
      h = appendRevision(h, rec(revision, revision - 1), "evolve", revision - 1)
    }
    expect(h.records).toHaveLength(HISTORY_CAP)
    expect(h.records[0].revision).toBe(6)
    expect(Math.min(...h.undoStack)).toBeGreaterThanOrEqual(6)
  })

  it("refreshSnapshot rewrites only the target revision", () => {
    let h = createHistory({ ...rec(1, null), source: "create" })
    h = appendRevision(h, rec(2, 1), "evolve", 1)
    const refreshed = refreshSnapshot(h, 1, snap(99))
    expect(refreshed.records[0].snapshot).toEqual(snap(99))
    expect(refreshed.records[1].snapshot).toEqual(snap(2))
  })

  it("persists to storage and ignores corrupt data", () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    }
    const store = new ObjectHistoryStore(storage)
    store.set(
      appendRevision(createHistory({ ...rec(1, null), source: "create" }), rec(2, 1), "evolve", 1),
    )
    const reopened = new ObjectHistoryStore(storage)
    expect(reopened.get("obj-h")?.records).toHaveLength(2)
    expect(reopened.get("obj-h")?.undoStack).toEqual([1])
    for (const key of data.keys()) data.set(key, "{not json")
    expect(new ObjectHistoryStore(storage).get("obj-h")).toBeUndefined()
  })
})

describe("evolution catalog", () => {
  it("is generated from the real op table", () => {
    const catalog = buildEvolutionCapabilityCatalog()
    for (const op of [
      "set-parameter",
      "add-state",
      "update-scene-node",
      "add-timer",
      "set-property",
    ]) {
      expect(catalog).toContain(`- ${op} `)
    }
    expect(catalog).toContain("spring-oscillator: set-property keys: mass")
    expect(catalog).toContain("range 0.2..5")
    expect(catalog).toContain("tcp-state-machine: no evolvable properties")
  })
})
