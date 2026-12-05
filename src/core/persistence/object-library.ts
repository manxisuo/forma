import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { restoreWithAdapter } from "@/core/object/adapter"
import { validateBlueprint, type ObjectBlueprint } from "@/core/object/blueprint"
import type { ObjectDescriptor } from "@/core/object/descriptor"
import { generateObjectId, OBJECT_ID_PATTERN } from "@/core/object/ids"
import { getObjectAdapter } from "@/core/object/type-registry"
import type { ObjectTypeId } from "@/core/object/types"
import { formatIssues, isRecord } from "@/core/object/validate"

export type StoredObjectSource = "demo" | "generated" | "imported"

export interface StoredObjectRecord {
  id: string
  objectType: ObjectTypeId
  name: string
  source: StoredObjectSource
  blueprint?: ObjectBlueprint
  /** Declarative objects only: the full definition, stored once here instead of in descriptor.state. */
  definition?: DeclarativeObjectDefinition
  descriptor: ObjectDescriptor
  /** Evolution revision (Phase 3). Missing on older records, which restore as revision 1. */
  revision?: number
  createdAt: string
  updatedAt: string
}

/** Descriptor without the (large) embedded definition; it lives in record.definition. */
export function stripEmbeddedDefinition(descriptor: ObjectDescriptor): ObjectDescriptor {
  if (descriptor.objectType !== "declarative" || !("definition" in descriptor.state))
    return descriptor
  const state = { ...descriptor.state }
  delete state.definition
  return { ...descriptor, state }
}

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

export const LIBRARY_STORAGE_KEY = "forma.objects.v1"
export const LIBRARY_FORMAT_VERSION = 1 as const

interface LibraryFile {
  version: typeof LIBRARY_FORMAT_VERSION
  records: StoredObjectRecord[]
}

export interface RestoredObject {
  ok: true
  record: StoredObjectRecord
  state: unknown
  descriptor: ObjectDescriptor
}

export type RestoreRecordResult = RestoredObject | { ok: false; message: string }

const SOURCES: StoredObjectSource[] = ["demo", "generated", "imported"]

/**
 * Full validation of a stored record through the registry adapter.
 * Domain state is re-derived from the descriptor (never trusted as-is).
 * Spring objects always come back paused.
 */
export function restoreRecord(input: unknown): RestoreRecordResult {
  if (!isRecord(input)) return { ok: false, message: "record must be an object" }
  const { id, objectType, name, source, blueprint, definition, descriptor, createdAt, updatedAt } =
    input
  if (typeof id !== "string" || !OBJECT_ID_PATTERN.test(id)) {
    return { ok: false, message: "record.id is invalid" }
  }
  const adapter = typeof objectType === "string" ? getObjectAdapter(objectType) : undefined
  if (!adapter) return { ok: false, message: `unknown objectType ${String(objectType)}` }
  if (typeof name !== "string" || !name.trim()) {
    return { ok: false, message: "record.name must be a non-empty string" }
  }
  if (!SOURCES.includes(source as StoredObjectSource)) {
    return { ok: false, message: "record.source is invalid" }
  }
  if (blueprint !== undefined) {
    const check = validateBlueprint(blueprint)
    if (!check.ok) return { ok: false, message: `blueprint: ${formatIssues(check.issues)}` }
  }
  if (!isRecord(descriptor)) return { ok: false, message: "record.descriptor must be an object" }
  if (descriptor.id !== id) return { ok: false, message: "descriptor.id does not match record.id" }

  if (definition !== undefined && objectType !== "declarative") {
    return { ok: false, message: "record.definition is only valid for declarative objects" }
  }
  let descriptorInput: Record<string, unknown> = descriptor
  if (objectType === "declarative" && definition !== undefined && isRecord(descriptor.state)) {
    descriptorInput = { ...descriptor, state: { ...descriptor.state, definition } }
  }

  const restored = restoreWithAdapter(adapter, descriptorInput)
  if (!restored.ok) return { ok: false, message: restored.message }

  let state = restored.state
  let projected = restored.descriptor
  if (adapter.typeId === "spring-oscillator") {
    state = { ...(state as Record<string, unknown>), running: false }
    projected = adapter.describe(state, {
      id,
      name: projected.name,
      summary: projected.summary,
    })
  }

  const now = new Date().toISOString()
  const record: StoredObjectRecord = {
    id,
    objectType: adapter.typeId,
    name: name.trim(),
    source: source as StoredObjectSource,
    ...(blueprint !== undefined ? { blueprint: blueprint as ObjectBlueprint } : {}),
    ...(adapter.typeId === "declarative"
      ? { definition: (state as { definition: DeclarativeObjectDefinition }).definition }
      : {}),
    descriptor: stripEmbeddedDefinition(projected),
    revision:
      typeof input.revision === "number" && Number.isInteger(input.revision) && input.revision >= 1
        ? input.revision
        : 1,
    createdAt: typeof createdAt === "string" ? createdAt : now,
    updatedAt: typeof updatedAt === "string" ? updatedAt : now,
  }
  return { ok: true, record, state, descriptor: projected }
}

export interface ImportReport {
  imported: StoredObjectRecord[]
  skipped: Array<{ index: number; message: string }>
}

/** Persistent object library over a localStorage-like backend. */
export class ObjectLibraryStore {
  constructor(private readonly storage: KeyValueStorage | undefined = defaultStorage()) {}

  list(): StoredObjectRecord[] {
    return this.read().records
  }

  get(id: string): StoredObjectRecord | undefined {
    return this.read().records.find((record) => record.id === id)
  }

  save(record: StoredObjectRecord): StoredObjectRecord {
    const file = this.read()
    const index = file.records.findIndex((item) => item.id === record.id)
    const stored: StoredObjectRecord = {
      ...record,
      createdAt: index >= 0 ? file.records[index].createdAt : record.createdAt,
      updatedAt: new Date().toISOString(),
    }
    if (index >= 0) file.records[index] = stored
    else file.records.push(stored)
    this.write(file)
    return stored
  }

  delete(id: string): boolean {
    const file = this.read()
    const next = file.records.filter((record) => record.id !== id)
    if (next.length === file.records.length) return false
    this.write({ ...file, records: next })
    return true
  }

  rename(id: string, name: string): StoredObjectRecord | undefined {
    const trimmed = name.trim()
    if (!trimmed) return undefined
    const record = this.get(id)
    if (!record) return undefined
    return this.save({
      ...record,
      name: trimmed,
      descriptor: { ...record.descriptor, name: trimmed },
    })
  }

  exportJson(): string {
    return JSON.stringify(this.read(), null, 2)
  }

  /**
   * Import a library file, a bare array, or a single record. Every record is fully
   * restored/validated; colliding ids get a fresh id so nothing is overwritten.
   */
  importJson(text: string): ImportReport {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return { imported: [], skipped: [{ index: 0, message: "不是有效的 JSON" }] }
    }
    const items = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.records)
        ? parsed.records
        : [parsed]

    const report: ImportReport = { imported: [], skipped: [] }
    const existing = new Set(this.list().map((record) => record.id))
    items.forEach((item, index) => {
      const restored = restoreRecord(item)
      if (!restored.ok) {
        report.skipped.push({ index, message: restored.message })
        return
      }
      let record = restored.record
      if (existing.has(record.id)) {
        const id = generateObjectId()
        record = { ...record, id, descriptor: { ...record.descriptor, id } }
      }
      record = { ...record, source: "imported" }
      existing.add(record.id)
      report.imported.push(this.save(record))
    })
    return report
  }

  private read(): LibraryFile {
    const empty: LibraryFile = { version: LIBRARY_FORMAT_VERSION, records: [] }
    if (!this.storage) return empty
    try {
      const raw = this.storage.getItem(LIBRARY_STORAGE_KEY)
      if (!raw) return empty
      const parsed: unknown = JSON.parse(raw)
      if (!isRecord(parsed) || !Array.isArray(parsed.records)) return empty
      return { version: LIBRARY_FORMAT_VERSION, records: parsed.records as StoredObjectRecord[] }
    } catch {
      return empty
    }
  }

  private write(file: LibraryFile): void {
    if (!this.storage) return
    try {
      this.storage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(file))
    } catch {
      // Quota or privacy mode: library stays in memory for this session.
    }
  }
}

function defaultStorage(): KeyValueStorage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}
