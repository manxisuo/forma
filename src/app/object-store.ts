import { computed, ref, shallowRef } from "vue"
import type { CreateDeclarativeSuccess } from "@/core/declarative/factory"
import type { DeclarativeState } from "@/core/declarative/types"
import type { CreateObjectSuccess } from "@/core/object/factory"
import { getObjectAdapter } from "@/core/object/type-registry"
import type { ObjectTypeId } from "@/core/object/types"
import {
  ObjectLibraryStore,
  restoreRecord,
  stripEmbeddedDefinition,
  type ImportReport,
  type StoredObjectRecord,
  type StoredObjectSource,
} from "@/core/persistence/object-library"

/** Live library entry. `state` is the latest domain state (updated outside reactivity on purpose). */
export interface ObjectInstance {
  id: string
  objectType: ObjectTypeId
  name: string
  summary: string
  source: StoredObjectSource
  blueprint?: StoredObjectRecord["blueprint"]
  state: unknown
  createdAt: string
}

const PERSIST_DEBOUNCE_MS = 400

/**
 * Reactive library of user objects ("我的对象"). Built-in demos stay in the
 * Workbench tabs; this store only holds generated / imported objects.
 */
export function createObjectStore(library: ObjectLibraryStore = new ObjectLibraryStore()) {
  const instances = shallowRef<ObjectInstance[]>([])
  const activeId = ref<string | null>(null)
  const loadErrors = ref<string[]>([])
  let timer: ReturnType<typeof setTimeout> | undefined
  const dirty = new Set<string>()

  const active = computed(() => instances.value.find((item) => item.id === activeId.value) ?? null)

  function toRecord(instance: ObjectInstance): StoredObjectRecord | undefined {
    const adapter = getObjectAdapter(instance.objectType)
    if (!adapter) return undefined
    const descriptor = adapter.describe(instance.state, {
      id: instance.id,
      name: instance.name,
      summary: instance.summary,
    })
    const now = new Date().toISOString()
    return {
      id: instance.id,
      objectType: instance.objectType,
      name: instance.name,
      source: instance.source,
      ...(instance.blueprint ? { blueprint: instance.blueprint } : {}),
      ...(instance.objectType === "declarative"
        ? { definition: (instance.state as DeclarativeState).definition }
        : {}),
      descriptor: stripEmbeddedDefinition(descriptor),
      createdAt: instance.createdAt,
      updatedAt: now,
    }
  }

  function persist(id: string): void {
    const instance = instances.value.find((item) => item.id === id)
    const record = instance ? toRecord(instance) : undefined
    if (record) library.save(record)
  }

  function flush(): void {
    if (timer) clearTimeout(timer)
    timer = undefined
    for (const id of dirty) persist(id)
    dirty.clear()
  }

  function load(): void {
    const loaded: ObjectInstance[] = []
    const errors: string[] = []
    for (const stored of library.list()) {
      const restored = restoreRecord(stored)
      if (!restored.ok) {
        errors.push(`${(stored as { name?: string }).name ?? "?"}: ${restored.message}`)
        continue
      }
      loaded.push({
        id: restored.record.id,
        objectType: restored.record.objectType,
        name: restored.record.name,
        summary: restored.descriptor.summary,
        source: restored.record.source,
        blueprint: restored.record.blueprint,
        state: restored.state,
        createdAt: restored.record.createdAt,
      })
    }
    instances.value = loaded
    loadErrors.value = errors
  }

  function addFromCreation(
    creation: CreateObjectSuccess,
    source: StoredObjectSource = "generated",
  ): ObjectInstance {
    const instance: ObjectInstance = {
      id: creation.id,
      objectType: creation.objectType,
      name: creation.name,
      summary: creation.descriptor.summary,
      source,
      blueprint: creation.blueprint,
      state: creation.state,
      createdAt: new Date().toISOString(),
    }
    instances.value = [...instances.value, instance]
    activeId.value = instance.id
    persist(instance.id)
    return instance
  }

  function addFromDeclarative(
    creation: CreateDeclarativeSuccess,
    source: StoredObjectSource = "generated",
  ): ObjectInstance {
    const instance: ObjectInstance = {
      id: creation.id,
      objectType: creation.objectType,
      name: creation.name,
      summary: creation.descriptor.summary,
      source,
      state: creation.state,
      createdAt: new Date().toISOString(),
    }
    instances.value = [...instances.value, instance]
    activeId.value = instance.id
    persist(instance.id)
    return instance
  }

  /** Called by experiment views on every state change; persistence is debounced. */
  function updateState(id: string, state: unknown): void {
    const instance = instances.value.find((item) => item.id === id)
    if (!instance) return
    instance.state = state
    dirty.add(id)
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, PERSIST_DEBOUNCE_MS)
  }

  function rename(id: string, name: string): boolean {
    const trimmed = name.trim()
    if (!trimmed) return false
    const instance = instances.value.find((item) => item.id === id)
    if (!instance) return false
    instance.name = trimmed
    instances.value = [...instances.value]
    persist(id)
    return true
  }

  function remove(id: string): void {
    instances.value = instances.value.filter((item) => item.id !== id)
    dirty.delete(id)
    library.delete(id)
    if (activeId.value === id) activeId.value = null
  }

  function select(id: string | null): void {
    activeId.value = id
  }

  function exportJson(): string {
    flush()
    return library.exportJson()
  }

  function importJson(text: string): ImportReport {
    flush()
    const report = library.importJson(text)
    load()
    return report
  }

  load()

  return {
    instances,
    activeId,
    active,
    loadErrors,
    addFromCreation,
    addFromDeclarative,
    updateState,
    rename,
    remove,
    select,
    flush,
    exportJson,
    importJson,
  }
}

export type ObjectStore = ReturnType<typeof createObjectStore>

let shared: ObjectStore | undefined

export function useObjectStore(): ObjectStore {
  shared ??= createObjectStore()
  return shared
}
