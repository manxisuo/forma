import { computed, ref, shallowRef } from "vue"
import type { CreateDeclarativeSuccess } from "@/core/declarative/factory"
import type { DeclarativeObjectDefinition, DeclarativeState } from "@/core/declarative/types"
import {
  getSharedCapabilityCatalog,
} from "@/ai/composition/capability"
import type { CreateObjectSuccess } from "@/core/object/factory"
import { getObjectAdapter } from "@/core/object/type-registry"
import type { ObjectTypeId } from "@/core/object/types"
import {
  buildEvolutionCandidate,
  captureSnapshot,
  restoreFromSnapshot,
} from "@/core/evolution/engine"
import type { ObjectDiff } from "@/core/evolution/diff"
import {
  appendRevision,
  canRedo as historyCanRedo,
  canUndo as historyCanUndo,
  createHistory,
  findRecord,
  ObjectHistoryStore,
  refreshSnapshot,
  type HistoryMove,
  type ObjectHistory,
} from "@/core/evolution/history"
import type {
  EvolvableObject,
  EvolutionFailure,
  ObjectEvolutionPatch,
  ObjectRevisionRecord,
  ObjectSnapshot,
  RevisionSource,
} from "@/core/evolution/types"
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
  /** Evolution revision: 1 on create, +1 per successful evolution / undo / redo. */
  revision: number
  createdAt: string
}

/** View model of an object's revision history (newest record first). */
export interface HistoryView {
  revision: number
  canUndo: boolean
  canRedo: boolean
  records: Array<
    Pick<ObjectRevisionRecord, "revision" | "parentRevision" | "summary" | "source" | "createdAt">
  >
}

export interface EvolutionApplied {
  ok: true
  revision: number
  diff: ObjectDiff
}

export type EvolutionApplyResult = EvolutionApplied | EvolutionFailure

const PERSIST_DEBOUNCE_MS = 400

/**
 * Reactive library of user objects ("我的对象"). Built-in demos stay in the
 * Workbench tabs; this store only holds generated / imported objects.
 */
export function createObjectStore(
  library: ObjectLibraryStore = new ObjectLibraryStore(),
  history: ObjectHistoryStore = new ObjectHistoryStore(),
) {
  const instances = shallowRef<ObjectInstance[]>([])
  /** Bumped whenever history changes so views depending on historyOf() recompute. */
  const historyTick = ref(0)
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
      revision: instance.revision,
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
        revision: restored.record.revision ?? 1,
        createdAt: restored.record.createdAt,
      })
    }
    instances.value = loaded
    loadErrors.value = errors
    for (const instance of loaded) syncCapabilityCatalogEntry(instance)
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
      revision: 1,
      createdAt: new Date().toISOString(),
    }
    instances.value = [...instances.value, instance]
    activeId.value = instance.id
    persist(instance.id)
    ensureHistory(instance)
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
      revision: 1,
      createdAt: new Date().toISOString(),
    }
    instances.value = [...instances.value, instance]
    activeId.value = instance.id
    persist(instance.id)
    ensureHistory(instance)
    syncCapabilityCatalogEntry(instance)
    return instance
  }

  /** Declarative definitions currently in the library (for Capability Catalog discovery). */
  function listDeclarativeDefinitions(): DeclarativeObjectDefinition[] {
    const defs: DeclarativeObjectDefinition[] = []
    for (const instance of instances.value) {
      if (instance.objectType !== "declarative") continue
      const definition = (instance.state as DeclarativeState | undefined)?.definition
      if (definition) defs.push(structuredClone(definition))
    }
    return defs
  }

  function syncCapabilityCatalogEntry(instance: ObjectInstance): void {
    if (instance.objectType !== "declarative") return
    const definition = (instance.state as DeclarativeState | undefined)?.definition
    if (!definition) return
    try {
      getSharedCapabilityCatalog().register(definition, {
        source: "library",
        libraryRecordId: instance.id,
        preferExisting: true,
      })
    } catch {
      // Catalog sync is best-effort; Definition remains source of truth in the library.
    }
  }

  function removeCapabilityCatalogEntry(instance: ObjectInstance | undefined): void {
    if (!instance || instance.objectType !== "declarative") return
    const definition = (instance.state as DeclarativeState | undefined)?.definition
    if (!definition) return
    // Only unregister library-sourced entries; never drop fixtures.
    const catalog = getSharedCapabilityCatalog()
    const existing = catalog.get(definition.definitionId)
    if (existing?.source === "library" && existing.metadata.libraryRecordId === instance.id) {
      catalog.unregister(definition.definitionId)
    }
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
    const removed = instances.value.find((item) => item.id === id)
    instances.value = instances.value.filter((item) => item.id !== id)
    dirty.delete(id)
    library.delete(id)
    history.delete(id)
    removeCapabilityCatalogEntry(removed)
    if (activeId.value === id) activeId.value = null
  }

  // -------------------------------------------------------------------------
  // Evolution (Phase 3): revision-checked, atomic, with history / undo / redo
  // -------------------------------------------------------------------------

  function toEvolvable(instance: ObjectInstance): EvolvableObject {
    return {
      id: instance.id,
      objectType: instance.objectType,
      name: instance.name,
      revision: instance.revision,
      state: instance.state,
    }
  }

  /** History for an instance; creates a baseline record when none (or a stale one) exists. */
  function ensureHistory(instance: ObjectInstance): ObjectHistory {
    const existing = history.get(instance.id)
    const latest = existing?.records[existing.records.length - 1]
    if (existing && latest?.revision === instance.revision) return existing
    const imported = instance.source === "imported"
    const created = createHistory({
      objectId: instance.id,
      revision: instance.revision,
      parentRevision: null,
      summary: imported ? "导入时的版本" : instance.revision === 1 ? "初始版本" : "载入时的版本",
      source: imported ? "import" : "create",
      snapshot: captureSnapshot(toEvolvable(instance)),
      createdAt: new Date().toISOString(),
    })
    history.set(created)
    return created
  }

  /** Swap in a new state as the next revision. Everything is computed before anything is stored. */
  function commit(
    instance: ObjectInstance,
    state: unknown,
    move: HistoryMove,
    source: RevisionSource,
    summary: string,
    snapshot: ObjectSnapshot,
    patch?: ObjectEvolutionPatch,
  ): number {
    const revision = instance.revision + 1
    const base = refreshSnapshot(
      ensureHistory(instance),
      instance.revision,
      captureSnapshot(toEvolvable(instance)),
    )
    const record: ObjectRevisionRecord = {
      objectId: instance.id,
      revision,
      parentRevision: instance.revision,
      summary,
      source,
      ...(patch ? { patch } : {}),
      snapshot,
      createdAt: new Date().toISOString(),
    }
    const nextHistory = appendRevision(base, record, move, instance.revision)

    const next: ObjectInstance = { ...instance, state, revision }
    instances.value = instances.value.map((item) => (item.id === instance.id ? next : item))
    history.set(nextHistory)
    dirty.delete(instance.id)
    persist(instance.id)
    syncCapabilityCatalogEntry(next)
    historyTick.value += 1
    return revision
  }

  function find(id: string): ObjectInstance | undefined {
    return instances.value.find((item) => item.id === id)
  }

  /** Candidate + diff for a patch against the live object. Never changes anything. */
  function previewEvolution(id: string, patch: unknown) {
    const instance = find(id)
    return buildEvolutionCandidate(instance ? toEvolvable(instance) : undefined, patch)
  }

  /**
   * Confirm an evolution: the whole pipeline (structure, revision check, apply, validate)
   * runs again on the live object right now; only if it passes is the state swapped.
   */
  function applyEvolution(
    id: string,
    patch: unknown,
    source: "llm-evolution" | "manual-patch" = "llm-evolution",
  ): EvolutionApplyResult {
    const instance = find(id)
    const build = buildEvolutionCandidate(instance ? toEvolvable(instance) : undefined, patch)
    if (!build.ok || !instance) return build as EvolutionFailure
    const revision = commit(
      instance,
      build.candidateState,
      "evolve",
      source,
      build.patch.summary,
      build.after,
      build.patch,
    )
    return { ok: true, revision, diff: build.diff }
  }

  function step(id: string, move: "undo" | "redo"): EvolutionApplyResult {
    const instance = find(id)
    const fail = (message: string): EvolutionFailure => ({
      ok: false,
      stage: "target",
      issues: [{ code: "domain_invalid", path: "history", message }],
      message,
    })
    if (!instance) return fail(`object "${id}" does not exist`)
    const current = ensureHistory(instance)
    const stack = move === "undo" ? current.undoStack : current.redoStack
    const target = stack[stack.length - 1]
    if (target === undefined) return fail(move === "undo" ? "没有可撤销的修改" : "没有可重做的修改")
    const record = findRecord(current, target)
    if (!record) return fail(`revision ${target} is no longer in the history`)

    const restored = restoreFromSnapshot(toEvolvable(instance), record.snapshot)
    if (!restored.ok) return restored
    const label = move === "undo" ? "撤销" : "重做"
    const revision = commit(
      instance,
      restored.state,
      move,
      move,
      `${label}：回到 r${target}（${record.summary}）`,
      captureSnapshot({ objectType: instance.objectType, state: restored.state }),
    )
    return { ok: true, revision, diff: restored.diff }
  }

  const undo = (id: string) => step(id, "undo")
  const redo = (id: string) => step(id, "redo")

  /** Reactive view of an object's revision history (reads historyTick + instances). */
  function historyOf(id: string): HistoryView | undefined {
    void historyTick.value
    const instance = find(id)
    if (!instance) return undefined
    // Read-only on purpose: this runs inside Vue computeds, so it must not create history.
    const stored = history.get(id)
    const current =
      stored?.records[stored.records.length - 1]?.revision === instance.revision
        ? stored
        : undefined
    return {
      revision: instance.revision,
      canUndo: historyCanUndo(current),
      canRedo: historyCanRedo(current),
      records: [...(current?.records ?? [])]
        .reverse()
        .map(({ revision, parentRevision, summary, source, createdAt }) => ({
          revision,
          parentRevision,
          summary,
          source,
          createdAt,
        })),
    }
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
    listDeclarativeDefinitions,
    updateState,
    rename,
    remove,
    select,
    previewEvolution,
    applyEvolution,
    undo,
    redo,
    historyOf,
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
