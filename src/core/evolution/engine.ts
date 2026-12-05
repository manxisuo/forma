import type { DeclarativeState } from "@/core/declarative/types"
import { formatIssues, type ValidationIssue } from "@/core/object/validate"
import {
  builtinPropertyDefs,
  evolveBuiltin,
  isBuiltinType,
  restoreBuiltinSnapshot,
  snapshotBuiltin,
  toPlain,
} from "./builtin"
import { evolveDeclarative, restoreDeclarativeSnapshot, snapshotDeclarative } from "./declarative"
import { diffSnapshots, type ObjectDiff } from "./diff"
import type {
  EvolvableObject,
  EvolutionFailure,
  EvolutionFailureStage,
  ObjectEvolutionPatch,
  ObjectSnapshot,
} from "./types"
import { validateEvolutionPatch } from "./validate"

/**
 * Pure evolution engine. It never mutates the live object: every function returns a
 * candidate (new state + snapshots + diff) or a failure. Committing is the store's job and
 * re-runs the same pipeline against the live object right before swapping state.
 *
 *   validate structure -> target exists / type -> baseRevision matches -> clone + apply ops
 *   -> full re-validation + rematerialize -> diff(base, candidate)
 */
export interface EvolutionCandidate {
  ok: true
  patch: ObjectEvolutionPatch
  objectType: string
  before: ObjectSnapshot
  after: ObjectSnapshot
  /** New domain state for the object (DeclarativeState / SpringState / ...). */
  candidateState: unknown
  diff: ObjectDiff
}

export type EvolutionBuild = EvolutionCandidate | EvolutionFailure

function failure(
  stage: EvolutionFailureStage,
  issues: ValidationIssue[],
  message = formatIssues(issues),
): EvolutionFailure {
  return { ok: false, stage, issues, message }
}

function isDeclarativeState(state: unknown): state is DeclarativeState {
  return typeof state === "object" && state !== null && "definition" in state
}

/** Definition-level snapshot of a live object (what history stores). */
export function captureSnapshot(
  object: Pick<EvolvableObject, "objectType" | "state">,
): ObjectSnapshot {
  if (object.objectType === "declarative") {
    return snapshotDeclarative(object.state as DeclarativeState)
  }
  return snapshotBuiltin(object.objectType, object.state)
}

export function buildEvolutionCandidate(
  object: EvolvableObject | undefined,
  rawInput: unknown,
): EvolutionBuild {
  // Patches are JSON by contract. Normalizing detaches them from callers (and from Vue
  // reactive proxies, which structuredClone rejects) before anything is cloned or stored.
  let input: unknown
  try {
    input = JSON.parse(JSON.stringify(rawInput))
  } catch {
    return failure("structure", [
      { code: "not_object", path: "patch", message: "patch must be JSON-serializable" },
    ])
  }
  const structure = validateEvolutionPatch(input)
  if (!structure.ok) return failure("structure", structure.issues, structure.message)
  const { patch } = structure

  if (!object) {
    return failure("target", [
      {
        code: "unknown_reference",
        path: "patch.objectId",
        message: `object "${patch.objectId}" does not exist`,
      },
    ])
  }
  if (object.id !== patch.objectId) {
    return failure("target", [
      {
        code: "unknown_reference",
        path: "patch.objectId",
        message: `patch targets "${patch.objectId}" but the object is "${object.id}"`,
      },
    ])
  }
  if (object.revision !== patch.baseRevision) {
    return failure("conflict", [
      {
        code: "domain_invalid",
        path: "patch.baseRevision",
        message: `object is at revision ${object.revision} but the patch was made for revision ${patch.baseRevision}`,
        hint: "the object changed after this patch was generated; generate it again",
      },
    ])
  }

  const identity = { id: object.id, name: object.name }

  if (object.objectType === "declarative") {
    if (!isDeclarativeState(object.state)) {
      return failure("target", [
        {
          code: "invalid_state",
          path: "object.state",
          message: "declarative object has no definition",
        },
      ])
    }
    const evolved = evolveDeclarative(object.state, identity, patch.ops)
    if (!evolved.ok) {
      const unsupported = evolved.issues.some((issue) => issue.code === "unsupported_schema")
      return failure(unsupported ? "unsupported" : "apply", evolved.issues, evolved.message)
    }
    const { before, after, state } = evolved.value
    return {
      ok: true,
      patch,
      objectType: object.objectType,
      before,
      after,
      candidateState: state,
      diff: diffSnapshots(before, after),
    }
  }

  if (!isBuiltinType(object.objectType)) {
    return failure("unsupported", [
      {
        code: "unknown_type",
        path: "object.objectType",
        message: `cannot evolve ${object.objectType}`,
      },
    ])
  }
  const plainState = toPlain(object.state)
  const evolved = evolveBuiltin(object.objectType, plainState, patch.ops)
  if (!evolved.ok) {
    return failure(evolved.unsupported ? "unsupported" : "apply", evolved.issues, evolved.message)
  }
  const { before, after, state } = evolved.value
  return {
    ok: true,
    patch,
    objectType: object.objectType,
    before,
    after,
    candidateState: state,
    diff: diffSnapshots(before, after, {
      propertyDefs: builtinPropertyDefs(object.objectType, object.state),
    }),
  }
}

export type SnapshotRestore = { ok: true; state: unknown; diff: ObjectDiff } | EvolutionFailure

/**
 * Undo / redo: validate and apply a stored snapshot onto the live object. Definition and
 * parameters come from the snapshot; simulation time, current state and variables stay live.
 */
export function restoreFromSnapshot(
  object: EvolvableObject,
  snapshot: ObjectSnapshot,
): SnapshotRestore {
  const identity = { id: object.id, name: object.name }
  const current = captureSnapshot(object)
  if (object.objectType === "declarative" && snapshot.kind === "declarative") {
    const restored = restoreDeclarativeSnapshot(
      object.state as DeclarativeState,
      identity,
      snapshot,
    )
    if (!restored.ok) return failure("apply", restored.issues, restored.message)
    return {
      ok: true,
      state: restored.value,
      diff: diffSnapshots(current, snapshotDeclarative(restored.value)),
    }
  }
  if (isBuiltinType(object.objectType) && snapshot.kind === "builtin") {
    const restored = restoreBuiltinSnapshot(object.objectType, toPlain(object.state), snapshot)
    if (!restored.ok) return failure("apply", restored.issues, restored.message)
    return {
      ok: true,
      state: restored.value,
      diff: diffSnapshots(current, snapshotBuiltin(object.objectType, restored.value), {
        propertyDefs: builtinPropertyDefs(object.objectType, object.state),
      }),
    }
  }
  return failure("target", [
    {
      code: "domain_invalid",
      path: "snapshot.kind",
      message: `snapshot kind "${snapshot.kind}" does not match object type ${object.objectType}`,
    },
  ])
}
