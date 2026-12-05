import type { ObjectDescriptor, ObjectPatch, PatchResult } from "./descriptor"
import type { ObjectKind } from "./types"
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
  id: string
  kind: ObjectKind
  describe: (state: TState) => ObjectDescriptor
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
  const domain = adapter.validateDomain(descriptor)
  if (!domain.ok) {
    return {
      ok: false,
      issues: domain.issues,
      message: formatIssues(domain.issues),
    }
  }

  const state = adapter.materialize(descriptor)
  const projected = adapter.describe(state)
  return { ok: true, state, descriptor: projected }
}

export function applyPatchWithAdapter<TState>(
  adapter: ObjectAdapter<TState>,
  state: TState,
  patch: ObjectPatch,
): PatchResult<TState> {
  return adapter.applyPatch(state, patch)
}
