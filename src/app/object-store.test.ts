import { describe, expect, it } from "vitest"
import { reactive, toRaw } from "vue"
import { createObjectFromDefinition } from "@/core/declarative/factory"
import type { DeclarativeState } from "@/core/declarative/types"
import { ObjectHistoryStore } from "@/core/evolution/history"
import type { ObjectEvolutionPatch } from "@/core/evolution/types"
import { createObjectFromBlueprint } from "@/core/object/factory"
import { ObjectLibraryStore, type KeyValueStorage } from "@/core/persistence/object-library"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { createObjectStore } from "./object-store"

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe("object store (declarative)", () => {
  it("adds a declarative object, persists the definition and restores it in a new store", () => {
    const storage = memoryStorage()
    const store = createObjectStore(new ObjectLibraryStore(storage))
    const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
    if (!created.ok) throw new Error(created.message)
    const instance = store.addFromDeclarative(created)
    expect(instance.objectType).toBe("declarative")
    expect(store.active.value?.id).toBe(created.id)

    const reopened = createObjectStore(new ObjectLibraryStore(storage))
    expect(reopened.loadErrors.value).toEqual([])
    const restored = reopened.instances.value[0]
    expect(restored.objectType).toBe("declarative")
    expect((restored.state as DeclarativeState).definition.definitionId).toBe("traffic-light")
    expect((restored.state as DeclarativeState).currentState).toBe("red")

    // export -> import keeps the definition and re-validates it
    const target = createObjectStore(new ObjectLibraryStore(memoryStorage()))
    const report = target.importJson(store.exportJson())
    expect(report.skipped).toEqual([])
    expect(target.instances.value).toHaveLength(1)
  })

  it("keeps a revision on every instance, persisted with the record", () => {
    const storage = memoryStorage()
    const store = createObjectStore(
      new ObjectLibraryStore(storage),
      new ObjectHistoryStore(storage),
    )
    const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
    if (!created.ok) throw new Error(created.message)
    const instance = store.addFromDeclarative(created)
    expect(instance.revision).toBe(1)
    const reopened = createObjectStore(
      new ObjectLibraryStore(storage),
      new ObjectHistoryStore(storage),
    )
    expect(reopened.instances.value[0].revision).toBe(1)
  })

  it("skips a stored declarative record whose definition was tampered with", () => {
    const data = new Map<string, string>()
    const storage: KeyValueStorage = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    }
    const store = createObjectStore(new ObjectLibraryStore(storage))
    const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
    if (!created.ok) throw new Error(created.message)
    store.addFromDeclarative(created)
    store.flush()

    for (const [key, value] of data) {
      data.set(key, value.replace(/"initial":\{"state":"red"/, '"initial":{"state":"nowhere"'))
    }
    const reopened = createObjectStore(new ObjectLibraryStore(storage))
    expect(reopened.instances.value).toHaveLength(0)
    expect(reopened.loadErrors.value.length).toBeGreaterThan(0)
  })
})

function evolutionSetup() {
  const storage = memoryStorage()
  const open = () =>
    createObjectStore(new ObjectLibraryStore(storage), new ObjectHistoryStore(storage))
  const store = open()
  const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
  if (!created.ok) throw new Error(created.message)
  const instance = store.addFromDeclarative(created)
  const patch = (value: number, baseRevision = 1): ObjectEvolutionPatch => ({
    schemaVersion: 1,
    objectId: instance.id,
    baseRevision,
    summary: `绿灯 ${value}s`,
    ops: [{ op: "set-parameter", key: "greenDuration", value }],
  })
  const green = () =>
    (store.instances.value.find((item) => item.id === instance.id)?.state as DeclarativeState)
      .parameters.greenDuration
  return { storage, open, store, instance, patch, green }
}

describe("object store evolution", () => {
  it("previews without touching the live object, then applies atomically", () => {
    const { store, instance, patch, green } = evolutionSetup()
    const preview = store.previewEvolution(instance.id, patch(30))
    expect(preview.ok).toBe(true)
    expect(green()).toBe(20)
    expect(store.historyOf(instance.id)?.revision).toBe(1)

    const applied = store.applyEvolution(instance.id, patch(30))
    expect(applied.ok).toBe(true)
    expect(green()).toBe(30)
    const view = store.historyOf(instance.id)
    expect(view?.revision).toBe(2)
    expect(view?.canUndo).toBe(true)
    expect(view?.canRedo).toBe(false)
    expect(view?.records.map((r) => [r.revision, r.source])).toEqual([
      [2, "llm-evolution"],
      [1, "create"],
    ])
  })

  it("rejects a stale patch and leaves the object, revision and history unchanged", () => {
    const { store, instance, patch, green } = evolutionSetup()
    expect(store.applyEvolution(instance.id, patch(30)).ok).toBe(true)
    const stale = store.applyEvolution(instance.id, patch(40, 1))
    expect(stale.ok).toBe(false)
    if (!stale.ok) expect(stale.stage).toBe("conflict")
    expect(green()).toBe(30)
    expect(store.historyOf(instance.id)?.revision).toBe(2)
    expect(store.historyOf(instance.id)?.records).toHaveLength(2)
  })

  it("never applies an invalid patch partially", () => {
    const { store, instance, patch, green } = evolutionSetup()
    const bad = patch(30)
    bad.ops.push({ op: "remove-state", id: "yellow" })
    expect(store.applyEvolution(instance.id, bad).ok).toBe(false)
    expect(green()).toBe(20)
    expect(store.historyOf(instance.id)?.revision).toBe(1)
  })

  it("undoes and redoes as new revisions without losing the redo chain", () => {
    const { store, instance, patch, green } = evolutionSetup()
    store.applyEvolution(instance.id, patch(30))
    store.applyEvolution(instance.id, patch(45, 2))
    expect(green()).toBe(45)

    expect(store.undo(instance.id).ok).toBe(true)
    expect(green()).toBe(30)
    expect(store.historyOf(instance.id)?.revision).toBe(4)
    expect(store.historyOf(instance.id)?.canRedo).toBe(true)

    expect(store.undo(instance.id).ok).toBe(true)
    expect(green()).toBe(20)
    expect(store.historyOf(instance.id)?.canUndo).toBe(false)
    expect(store.undo(instance.id).ok).toBe(false)

    expect(store.redo(instance.id).ok).toBe(true)
    expect(green()).toBe(30)
    expect(store.redo(instance.id).ok).toBe(true)
    expect(green()).toBe(45)
    expect(store.redo(instance.id).ok).toBe(false)
    const sources = store.historyOf(instance.id)?.records.map((r) => r.source)
    expect(sources).toEqual([
      "redo",
      "redo",
      "undo",
      "undo",
      "llm-evolution",
      "llm-evolution",
      "create",
    ])
  })

  it("a new evolution after undo clears redo", () => {
    const { store, instance, patch, green } = evolutionSetup()
    store.applyEvolution(instance.id, patch(30))
    store.undo(instance.id)
    expect(store.historyOf(instance.id)?.canRedo).toBe(true)
    store.applyEvolution(instance.id, patch(50, 3))
    expect(green()).toBe(50)
    expect(store.historyOf(instance.id)?.canRedo).toBe(false)
  })

  it("undo keeps the live runtime position (no rewinding of time or state)", () => {
    const { store, instance, patch } = evolutionSetup()
    store.applyEvolution(instance.id, patch(30))
    const live = store.instances.value[0].state as DeclarativeState
    store.updateState(instance.id, { ...live, time: 42, currentState: "green", elapsedInState: 3 })
    store.undo(instance.id)
    const after = store.instances.value[0].state as DeclarativeState
    expect(after.parameters.greenDuration).toBe(20)
    expect(after.time).toBe(42)
    expect(after.currentState).toBe("green")
    expect(after.elapsedInState).toBe(3)
  })

  it("undo returns to the parameters the user saw, including Inspector tweaks made before evolving", () => {
    const { store, instance, patch } = evolutionSetup()
    const live = store.instances.value[0].state as DeclarativeState
    store.updateState(instance.id, { ...live, parameters: { ...live.parameters, redDuration: 40 } })
    store.applyEvolution(instance.id, patch(30))
    store.undo(instance.id)
    const after = store.instances.value[0].state as DeclarativeState
    expect(after.parameters.redDuration).toBe(40)
    expect(after.parameters.greenDuration).toBe(20)
  })

  it("persists revision and history; undo still works after reopening", () => {
    const { store, open, instance, patch } = evolutionSetup()
    store.applyEvolution(instance.id, patch(30))
    store.flush()
    const reopened = open()
    const restored = reopened.instances.value[0]
    expect(restored.revision).toBe(2)
    expect((restored.state as DeclarativeState).parameters.greenDuration).toBe(30)
    expect(reopened.historyOf(instance.id)?.canUndo).toBe(true)
    expect(reopened.undo(instance.id).ok).toBe(true)
    expect((reopened.instances.value[0].state as DeclarativeState).parameters.greenDuration).toBe(
      20,
    )
    expect(reopened.instances.value[0].revision).toBe(3)
  })

  it("evolves a built-in spring through the adapter and undoes it", () => {
    const storage = memoryStorage()
    const store = createObjectStore(
      new ObjectLibraryStore(storage),
      new ObjectHistoryStore(storage),
    )
    const created = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: "spring-oscillator",
      name: "弹簧",
      parameters: { mass: 1, stiffness: 8, damping: 0.4 },
    })
    if (!created.ok) throw new Error(created.message)
    const instance = store.addFromCreation(created)
    const patch: ObjectEvolutionPatch = {
      schemaVersion: 1,
      objectId: instance.id,
      baseRevision: 1,
      summary: "质量改为 3",
      ops: [{ op: "set-property", key: "mass", value: 3 }],
    }
    expect(store.applyEvolution(instance.id, patch).ok).toBe(true)
    const mass = () => (store.instances.value[0].state as { params: { mass: number } }).params.mass
    expect(mass()).toBe(3)
    expect(store.undo(instance.id).ok).toBe(true)
    expect(mass()).toBe(1)
    expect(store.redo(instance.id).ok).toBe(true)
    expect(mass()).toBe(3)
  })

  it("copes with Vue reactive proxies (built-in views emit them) and reactive patches", () => {
    const storage = memoryStorage()
    const store = createObjectStore(
      new ObjectLibraryStore(storage),
      new ObjectHistoryStore(storage),
    )
    const created = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: "spring-oscillator",
      name: "弹簧",
      parameters: { mass: 1, stiffness: 8, damping: 0.4 },
    })
    if (!created.ok) throw new Error(created.message)
    const instance = store.addFromCreation(created)
    store.updateState(instance.id, reactive(structuredClone(created.state as object)))
    const patch = reactive({
      schemaVersion: 1,
      objectId: instance.id,
      baseRevision: 1,
      summary: "质量改为 3",
      ops: [{ op: "set-property", key: "mass", value: 3 }],
    })
    expect(store.applyEvolution(instance.id, patch).ok).toBe(true)
    expect(() => structuredClone(toRaw(store.instances.value[0].state))).not.toThrow()

    const traffic = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
    if (!traffic.ok) throw new Error(traffic.message)
    const light = store.addFromDeclarative(traffic)
    const scenePatch = reactive({
      schemaVersion: 1,
      objectId: light.id,
      baseRevision: 1,
      summary: "绿灯改色",
      ops: [
        {
          op: "update-scene-node",
          path: [3],
          patch: { bindings: { fill: { op: "const", value: "#00ff00" } } },
        },
      ],
    })
    expect(store.applyEvolution(light.id, scenePatch).ok).toBe(true)
  })

  it("drops history when an object is removed", () => {
    const { store, instance, patch } = evolutionSetup()
    store.applyEvolution(instance.id, patch(30))
    store.remove(instance.id)
    expect(store.historyOf(instance.id)).toBeUndefined()
    expect(store.applyEvolution(instance.id, patch(30, 2)).ok).toBe(false)
  })
})
