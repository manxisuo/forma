import { describe, expect, it } from "vitest"
import { createObjectFromBlueprint, type CreateObjectSuccess } from "@/core/object/factory"
import {
  LIBRARY_STORAGE_KEY,
  ObjectLibraryStore,
  restoreRecord,
  type KeyValueStorage,
  type StoredObjectRecord,
} from "./object-library"

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function spring(overrides: Record<string, unknown> = {}): CreateObjectSuccess {
  const result = createObjectFromBlueprint({
    schemaVersion: 1,
    objectType: "spring-oscillator",
    name: "弹簧 A",
    parameters: { mass: 2, stiffness: 15, ...overrides },
  })
  if (!result.ok) throw new Error(result.message)
  return result
}

function recordOf(creation: CreateObjectSuccess): StoredObjectRecord {
  const now = "2026-01-01T00:00:00.000Z"
  return {
    id: creation.id,
    objectType: creation.objectType,
    name: creation.name,
    source: "generated",
    blueprint: creation.blueprint,
    descriptor: creation.descriptor,
    createdAt: now,
    updatedAt: now,
  }
}

describe("ObjectLibraryStore", () => {
  it("saves, lists, gets, renames and deletes", () => {
    const store = new ObjectLibraryStore(memoryStorage())
    const created = spring()
    store.save(recordOf(created))
    expect(store.list()).toHaveLength(1)
    expect(store.get(created.id)?.name).toBe("弹簧 A")

    const renamed = store.rename(created.id, "  新名字 ")
    expect(renamed?.name).toBe("新名字")
    expect(store.get(created.id)?.descriptor.name).toBe("新名字")
    expect(store.rename(created.id, "   ")).toBeUndefined()

    expect(store.delete(created.id)).toBe(true)
    expect(store.delete(created.id)).toBe(false)
    expect(store.list()).toEqual([])
  })

  it("keeps createdAt on update", () => {
    const store = new ObjectLibraryStore(memoryStorage())
    const created = spring()
    store.save(recordOf(created))
    const again = store.save({ ...recordOf(created), createdAt: "2030-01-01T00:00:00.000Z" })
    expect(again.createdAt).toBe("2026-01-01T00:00:00.000Z")
  })

  it("tolerates corrupt storage", () => {
    const storage = memoryStorage()
    storage.setItem(LIBRARY_STORAGE_KEY, "{oops")
    expect(new ObjectLibraryStore(storage).list()).toEqual([])
  })

  it("exports and imports; colliding ids get fresh ids and records are marked imported", () => {
    const source = new ObjectLibraryStore(memoryStorage())
    const created = spring()
    source.save(recordOf(created))
    const json = source.exportJson()

    const target = new ObjectLibraryStore(memoryStorage())
    const first = target.importJson(json)
    expect(first.imported).toHaveLength(1)
    expect(first.imported[0].id).toBe(created.id)
    expect(first.imported[0].source).toBe("imported")

    const second = target.importJson(json)
    expect(second.imported).toHaveLength(1)
    expect(second.imported[0].id).not.toBe(created.id)
    expect(second.imported[0].descriptor.id).toBe(second.imported[0].id)
    expect(target.list()).toHaveLength(2)
  })

  it("skips invalid records on import with a reason", () => {
    const target = new ObjectLibraryStore(memoryStorage())
    const good = recordOf(spring())
    const bad = {
      ...recordOf(spring()),
      descriptor: { ...recordOf(spring()).descriptor, objectType: "nope" },
    }
    const report = target.importJson(JSON.stringify([good, bad, 42]))
    expect(report.imported).toHaveLength(1)
    expect(report.skipped.map((s) => s.index)).toEqual([1, 2])
    expect(target.importJson("not json").skipped).toHaveLength(1)
  })

  it("never persists an API key", () => {
    const storage = memoryStorage()
    new ObjectLibraryStore(storage).save(recordOf(spring()))
    expect([...storage.data.values()].join("")).not.toMatch(/api[_-]?key|sk-/i)
  })
})

describe("restoreRecord", () => {
  it("forces spring objects to paused on restore", () => {
    const created = spring()
    const descriptor = structuredClone(created.descriptor)
    ;(descriptor.state as { running: boolean }).running = true
    descriptor.properties.running = true
    const restored = restoreRecord({ ...recordOf(created), descriptor })
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect((restored.state as { running: boolean }).running).toBe(false)
    expect((restored.descriptor.state as { running: boolean }).running).toBe(false)
  })

  it("rejects authority conflicts and id mismatches", () => {
    const created = spring()
    const conflict = structuredClone(created.descriptor)
    conflict.properties.k = 22
    expect(restoreRecord({ ...recordOf(created), descriptor: conflict }).ok).toBe(false)
    expect(restoreRecord({ ...recordOf(created), id: "other-id" }).ok).toBe(false)
  })

  it("rejects an invalid stored blueprint", () => {
    const created = spring()
    const result = restoreRecord({
      ...recordOf(created),
      blueprint: { ...created.blueprint, code: "alert(1)" },
    })
    expect(result.ok).toBe(false)
  })
})
