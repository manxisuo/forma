import type { ObjectAdapter } from "@/core/object/adapter"
import { assertProjectionAgreement } from "@/core/object/authority"
import type {
  ObjectDescriptor,
  ObjectIdentity,
  ObjectPatch,
  PatchResult,
} from "@/core/object/descriptor"
import { validatePatch } from "@/core/object/patch"
import type { ValidationResult } from "@/core/object/validate"
import { restoreRuntime, tryRestoreRuntime } from "./runtime"
import type { DeclarativeState } from "./types"

/**
 * ObjectAdapter bridge for `objectType: "declarative"`. The adapter state is the plain
 * serializable DeclarativeState (definition included); every operation re-hydrates a
 * runtime from it, so the adapter stays pure like the builtin ones. Views that tick
 * hold a DeclarativeObjectRuntime directly and only use the adapter for restore/patch.
 */
export const declarativeAdapter: ObjectAdapter<DeclarativeState> = {
  typeId: "declarative",
  kind: "state-machine",

  describe(state: DeclarativeState, identity?: ObjectIdentity): ObjectDescriptor {
    return restoreRuntime(state, identity).toDescriptor(identity)
  },

  validateDomain(descriptor: ObjectDescriptor): ValidationResult {
    const created = tryRestoreRuntime(descriptor.state, {
      id: descriptor.id,
      name: descriptor.name,
    })
    if (!created.ok) return { ok: false, issues: created.issues }

    const { runtime } = created
    const projected = runtime.toDescriptor({
      id: descriptor.id,
      name: descriptor.name,
      summary: descriptor.summary,
    })
    const def = runtime.definition
    const derived = new Set<string>(["elapsedInState"])
    for (const variable of def.variables) if (variable.type === "number") derived.add(variable.key)
    for (const item of def.computed) if (item.type === "number") derived.add(item.key)

    const keys = Object.keys(projected.properties)
    return assertProjectionAgreement({
      projected,
      incomingProperties: descriptor.properties,
      authoritativeKeys: keys.filter((key) => !derived.has(key)),
      derivedNumberKeys: keys.filter((key) => derived.has(key)),
      epsilon: 0.01,
    })
  },

  materialize(descriptor: ObjectDescriptor): DeclarativeState {
    return restoreRuntime(descriptor.state, {
      id: descriptor.id,
      name: descriptor.name,
    }).getSnapshot()
  },

  applyPatch(state: DeclarativeState, patch: ObjectPatch): PatchResult<DeclarativeState> {
    const created = tryRestoreRuntime(state)
    if (!created.ok) return { ok: false, message: created.message, state }
    const { runtime } = created

    const gate = validatePatch(runtime.toDescriptor(), patch)
    if (!gate.ok) return { ok: false, message: gate.message, state }

    const result =
      patch.op === "setProperty"
        ? runtime.setParameter(patch.key, patch.value)
        : runtime.invoke(patch.behaviorId)
    return {
      ok: result.ok,
      message: result.message,
      state: result.ok ? runtime.getSnapshot() : state,
    }
  },
}
