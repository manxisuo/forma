import { isRecord } from "@/core/object/validate"
import type { KeyValueStorage } from "@/core/persistence/object-library"
import type { ObjectRevisionRecord, ObjectSnapshot } from "./types"

/**
 * Revision history. Revision numbers only ever grow (undo / redo are new revisions with
 * their own record); `undoStack` / `redoStack` hold the revision numbers whose snapshot
 * to restore next. Records are capped to protect localStorage.
 */
export const HISTORY_CAP = 20
export const HISTORY_STORAGE_KEY = "forma.object-history.v1"
export const HISTORY_FORMAT_VERSION = 1 as const
/** Soft ceiling for the serialized history file (characters). */
const MAX_STORAGE_CHARS = 2_000_000

export interface ObjectHistory {
  objectId: string
  records: ObjectRevisionRecord[]
  undoStack: number[]
  redoStack: number[]
}

export function createHistory(baseline: ObjectRevisionRecord): ObjectHistory {
  return { objectId: baseline.objectId, records: [baseline], undoStack: [], redoStack: [] }
}

export function findRecord(
  history: ObjectHistory,
  revision: number,
): ObjectRevisionRecord | undefined {
  return history.records.find((record) => record.revision === revision)
}

/**
 * Overwrite the snapshot stored for `revision` with the object's actual state at the moment
 * it is left, so undo returns to exactly what the user saw (parameters tweaked via the
 * Inspector included), not just to the state at commit time.
 */
export function refreshSnapshot(
  history: ObjectHistory,
  revision: number,
  snapshot: ObjectSnapshot,
): ObjectHistory {
  return {
    ...history,
    records: history.records.map((record) =>
      record.revision === revision ? { ...record, snapshot } : record,
    ),
  }
}

export type HistoryMove = "evolve" | "undo" | "redo"

/** Append the record for a new revision created by `move` while leaving `fromRevision`. */
export function appendRevision(
  history: ObjectHistory,
  record: ObjectRevisionRecord,
  move: HistoryMove,
  fromRevision: number,
  cap: number = HISTORY_CAP,
): ObjectHistory {
  let undoStack = [...history.undoStack]
  let redoStack = [...history.redoStack]
  if (move === "evolve") {
    undoStack.push(fromRevision)
    redoStack = []
  } else if (move === "undo") {
    undoStack.pop()
    redoStack.push(fromRevision)
  } else {
    redoStack.pop()
    undoStack.push(fromRevision)
  }
  let records = [...history.records, record]
  if (records.length > cap) records = records.slice(records.length - cap)
  const kept = new Set(records.map((item) => item.revision))
  undoStack = undoStack.filter((revision) => kept.has(revision))
  redoStack = redoStack.filter((revision) => kept.has(revision))
  return { objectId: history.objectId, records, undoStack, redoStack }
}

export function canUndo(history: ObjectHistory | undefined): boolean {
  return Boolean(history && history.undoStack.length > 0)
}

export function canRedo(history: ObjectHistory | undefined): boolean {
  return Boolean(history && history.redoStack.length > 0)
}

// ---------------------------------------------------------------------------
// Persistence (separate key from the object library)
// ---------------------------------------------------------------------------

function defaultStorage(): KeyValueStorage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}

function isIntArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => Number.isInteger(item))
}

function parseHistory(value: unknown): ObjectHistory | undefined {
  if (!isRecord(value) || typeof value.objectId !== "string") return undefined
  if (
    !Array.isArray(value.records) ||
    !isIntArray(value.undoStack) ||
    !isIntArray(value.redoStack)
  ) {
    return undefined
  }
  const records = value.records.filter(
    (record): record is ObjectRevisionRecord =>
      isRecord(record) &&
      Number.isInteger(record.revision) &&
      typeof record.summary === "string" &&
      typeof record.source === "string" &&
      isRecord(record.snapshot),
  )
  if (!records.length) return undefined
  return {
    objectId: value.objectId,
    records,
    undoStack: value.undoStack,
    redoStack: value.redoStack,
  }
}

/**
 * History store with an in-memory cache and write-through persistence. Without a storage
 * backend (tests, privacy mode) it simply stays in memory. Never holds API keys: records
 * contain patches and definition snapshots only.
 */
export class ObjectHistoryStore {
  private cache = new Map<string, ObjectHistory>()
  private loaded = false

  constructor(private readonly storage: KeyValueStorage | undefined = defaultStorage()) {}

  get(objectId: string): ObjectHistory | undefined {
    this.load()
    return this.cache.get(objectId)
  }

  set(history: ObjectHistory): void {
    this.load()
    this.cache.set(history.objectId, history)
    this.write()
  }

  delete(objectId: string): void {
    this.load()
    if (this.cache.delete(objectId)) this.write()
  }

  private load(): void {
    if (this.loaded) return
    this.loaded = true
    if (!this.storage) return
    try {
      const raw = this.storage.getItem(HISTORY_STORAGE_KEY)
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (!isRecord(parsed) || !isRecord(parsed.histories)) return
      for (const value of Object.values(parsed.histories)) {
        const history = parseHistory(value)
        if (history) this.cache.set(history.objectId, history)
      }
    } catch {
      // Corrupt history is ignored: objects keep working, they just lose undo.
    }
  }

  private write(): void {
    if (!this.storage) return
    try {
      let text = this.serialize()
      // Protect the shared localStorage quota: drop the oldest records of the biggest history.
      for (let guard = 0; text.length > MAX_STORAGE_CHARS && guard < 200; guard += 1) {
        const biggest = [...this.cache.values()]
          .filter((history) => history.records.length > 1)
          .sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0]
        if (!biggest) break
        const records = biggest.records.slice(1)
        const kept = new Set(records.map((item) => item.revision))
        this.cache.set(biggest.objectId, {
          ...biggest,
          records,
          undoStack: biggest.undoStack.filter((revision) => kept.has(revision)),
          redoStack: biggest.redoStack.filter((revision) => kept.has(revision)),
        })
        text = this.serialize()
      }
      this.storage.setItem(HISTORY_STORAGE_KEY, text)
    } catch {
      // Quota or privacy mode: history stays in memory for this session.
    }
  }

  private serialize(): string {
    return JSON.stringify({
      version: HISTORY_FORMAT_VERSION,
      histories: Object.fromEntries(this.cache),
    })
  }
}
