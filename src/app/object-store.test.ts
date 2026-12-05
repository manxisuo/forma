import { describe, expect, it } from "vitest"
import { createObjectFromDefinition } from "@/core/declarative/factory"
import type { DeclarativeState } from "@/core/declarative/types"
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
