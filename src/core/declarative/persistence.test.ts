import { describe, expect, it } from "vitest"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import {
  ObjectLibraryStore,
  restoreRecord,
  stripEmbeddedDefinition,
  type KeyValueStorage,
  type StoredObjectRecord,
} from "@/core/persistence/object-library"
import { getObjectAdapter } from "@/core/object/type-registry"
import { createObjectFromDefinition } from "./factory"
import { restoreRuntime } from "./runtime"

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function declarativeRecord(): StoredObjectRecord {
  const created = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION, { id: "obj-light1" })
  if (!created.ok) throw new Error(created.message)
  const now = "2026-01-01T00:00:00.000Z"
  return {
    id: created.id,
    objectType: "declarative",
    name: created.name,
    source: "demo",
    definition: created.definition,
    descriptor: stripEmbeddedDefinition(created.descriptor),
    createdAt: now,
    updatedAt: now,
  }
}

describe("declarative persistence", () => {
  it("resolves the adapter by object type", () => {
    expect(getObjectAdapter("declarative")?.typeId).toBe("declarative")
    expect(getObjectAdapter("triangle")?.typeId).toBe("triangle")
    expect(getObjectAdapter("nope")).toBeUndefined()
  })

  it("stores the definition once, on the record, not inside descriptor.state", () => {
    const record = declarativeRecord()
    expect("definition" in record.descriptor.state).toBe(false)
    expect(record.definition?.definitionId).toBe("traffic-light")
  })

  it("restores a record by re-injecting and re-validating the definition", () => {
    const stored = JSON.parse(JSON.stringify(declarativeRecord()))
    const restored = restoreRecord(stored)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.record.objectType).toBe("declarative")
    expect(restored.record.definition?.definitionId).toBe("traffic-light")
    expect("definition" in restored.record.descriptor.state).toBe(false)
    expect(restoreRuntime(restored.state).currentState).toBe("red")
  })

  it("rejects records with a missing, tampered or misplaced definition", () => {
    const base = JSON.parse(JSON.stringify(declarativeRecord()))

    const missing = { ...base }
    delete missing.definition
    expect(restoreRecord(missing).ok).toBe(false)

    const tampered = JSON.parse(JSON.stringify(base))
    tampered.definition.presentation.scene.children.push({ type: "foreignObject" })
    expect(restoreRecord(tampered).ok).toBe(false)

    const mismatched = JSON.parse(JSON.stringify(base))
    mismatched.definition.definitionId = "other"
    expect(restoreRecord(mismatched).ok).toBe(false)

    const spring = { ...base, objectType: "spring-oscillator" }
    expect(restoreRecord(spring).ok).toBe(false)
  })

  it("round-trips through the library store and export/import", () => {
    const store = new ObjectLibraryStore(memoryStorage())
    store.save(declarativeRecord())
    expect(store.list()).toHaveLength(1)
    expect(restoreRecord(store.list()[0]).ok).toBe(true)

    const other = new ObjectLibraryStore(memoryStorage())
    const report = other.importJson(store.exportJson())
    expect(report.skipped).toEqual([])
    expect(report.imported).toHaveLength(1)
    expect(report.imported[0].definition?.definitionId).toBe("traffic-light")
  })
})
