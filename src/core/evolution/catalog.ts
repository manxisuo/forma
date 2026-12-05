import { MAX_EVOLUTION_OPS, OP_SPECS } from "./op-specs"
import { BUILTIN_EVOLVABLE, builtinPropertyDefs } from "./builtin"
import { createObjectFromBlueprint } from "@/core/object/factory"

/** Property metadata (label, unit, range) of the evolvable built-in properties, from real objects. */
function builtinPropertyLines(): string[] {
  const lines: string[] = []
  for (const [typeId, keys] of Object.entries(BUILTIN_EVOLVABLE)) {
    if (!keys.length) {
      lines.push(
        `- ${typeId}: no evolvable properties. Every structural change is unsupported (answer status "unsupported").`,
      )
      continue
    }
    const sample = createObjectFromBlueprint({
      schemaVersion: 1,
      objectType: typeId,
      name: "catalog-sample",
      parameters: {},
    })
    const defs = sample.ok ? builtinPropertyDefs(typeId, sample.state) : []
    const described = keys.map((key) => {
      const def = defs.find((item) => item.key === key)
      if (!def) return key
      const bits: string[] = [def.type]
      if (def.unit) bits.push(def.unit)
      if (def.min !== undefined && def.max !== undefined) bits.push(`range ${def.min}..${def.max}`)
      return `${key} (${bits.join(", ")})`
    })
    lines.push(`- ${typeId}: set-property keys: ${described.join("; ")}`)
  }
  return lines
}

/**
 * Capability text for evolution prompts. Generated from OP_SPECS and BUILTIN_EVOLVABLE, the
 * same tables the validator and the apply engine use, so it only lists what really works.
 */
export function buildEvolutionCapabilityCatalog(): string {
  const declarative = Object.entries(OP_SPECS).filter(([, spec]) => spec.target === "declarative")
  const builtin = Object.entries(OP_SPECS).filter(([, spec]) => spec.target === "builtin")
  const opLine = ([name, spec]: [string, (typeof OP_SPECS)[keyof typeof OP_SPECS]]) => {
    const fields = Object.entries(spec.fields)
      .map(([key, field]) => `${key}${field.required ? "" : "?"}: ${field.doc}`)
      .join(", ")
    return `- ${name} { ${fields} } — ${spec.doc}`
  }

  return [
    "## evolution ops (ObjectEvolutionPatch.ops; each op is an object with an `op` field)",
    `A patch has at most ${MAX_EVOLUTION_OPS} ops. They run in order on a copy; the whole patch is rejected if any op or the resulting object is invalid (nothing is partly applied).`,
    "Change only what the user asked for; leave everything else untouched. Never regenerate the whole definition unless the user asks for a redesign.",
    "",
    'declarative objects (objectType "declarative"):',
    ...declarative.map(opLine),
    "",
    "declarative rules:",
    "- expressions inside ops use the same JSON AST as the definition (no code strings).",
    "- ids/keys of existing states, events, parameters and computed values are stable: reference them, do not rename them.",
    "- removing something that is still referenced fails; remove or rewire the references in earlier ops of the same patch.",
    "- transitions, scene nodes and timers are edited by id / child-index path. Scene paths are child indices from the root, e.g. [3] is the 4th child of the root; read them from the given definition.",
    "- update-scene-node merges: set a key to null to remove it. A `bindings` entry replaces that attribute's expression entirely.",
    "- after a structural change the object is paused and keeps its current state when that state still exists; a patch that only contains set-parameter keeps running.",
    "",
    "built-in objects:",
    ...builtin.map(opLine),
    ...builtinPropertyLines(),
    "- built-in objects have no structural evolution: anything else (new states, new parameters, new shapes, new behaviours) is unsupported.",
  ].join("\n")
}
