import type { ObjectDescriptor, ObjectIdentity, ObjectPatch, PatchResult } from "./descriptor"
import type { ObjectKind, ObjectTypeId } from "./types"
import {
  formatIssues,
  validateDescriptor,
  type ValidationIssue,
  type ValidationResult,
} from "./validate"

export interface RestoreSuccess<TState> {
  ok: true
  state: TState
  descriptor: ObjectDescriptor
}

export interface RestoreFailure {
  ok: false
  issues: ValidationIssue[]
  message: string
}

export type RestoreResult<TState> = RestoreSuccess<TState> | RestoreFailure

/**
 * Thin object operation protocol. Domain rules stay in adapters/models;
 * callers (Inspector / restore dock) only speak describe / restore / patch.
 */
export interface ObjectAdapter<TState> {
  /** Domain model type this adapter handles (replaces the old fixed demo id). */
  typeId: ObjectTypeId
  kind: ObjectKind
  describe: (state: TState, identity?: ObjectIdentity) => ObjectDescriptor
  validateDomain: (descriptor: ObjectDescriptor) => ValidationResult
  /** Build domain state from authoritative descriptor.state after checks. */
  materialize: (descriptor: ObjectDescriptor) => TState
  applyPatch: (state: TState, patch: ObjectPatch) => PatchResult<TState>
}

export function restoreWithAdapter<TState>(
  adapter: ObjectAdapter<TState>,
  input: unknown,
): RestoreResult<TState> {
  const structural = validateDescriptor(input)
  if (!structural.ok) {
    return {
      ok: false,
      issues: structural.issues,
      message: formatIssues(structural.issues),
    }
  }

  const descriptor = input as ObjectDescriptor
  if (descriptor.objectType !== adapter.typeId) {
    const issues: ValidationIssue[] = [
      {
        code: "domain_invalid",
        path: "objectType",
        message: `adapter handles "${adapter.typeId}" but descriptor is "${descriptor.objectType}"`,
        hint: "restore with the adapter registered for descriptor.objectType",
      },
    ]
    return { ok: false, issues, message: formatIssues(issues) }
  }
  const domain = adapter.validateDomain(descriptor)
  if (!domain.ok) {
    return {
      ok: false,
      issues: domain.issues,
      message: formatIssues(domain.issues),
    }
  }

  const state = adapter.materialize(descriptor)
  // Preserve instance identity from the incoming descriptor.
  const projected = adapter.describe(state, {
    id: descriptor.id,
    name: descriptor.name,
    summary: descriptor.summary,
  })
  return { ok: true, state, descriptor: projected }
}

export function applyPatchWithAdapter<TState>(
  adapter: ObjectAdapter<TState>,
  state: TState,
  patch: ObjectPatch,
): PatchResult<TState> {
  return adapter.applyPatch(state, patch)
}
