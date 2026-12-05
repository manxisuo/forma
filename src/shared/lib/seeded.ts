import { toRaw } from "vue"
import type { ObjectIdentity } from "@/core/object/descriptor"

/** Initial state + identity handed to an experiment view when it hosts a library object. */
export interface SeededObject<TState> {
  state: TState
  identity: ObjectIdentity
}

/** Detached deep copy so the view never mutates the library's copy of the state. */
export function cloneSeedState<TState>(state: TState): TState {
  return structuredClone(toRaw(state))
}
