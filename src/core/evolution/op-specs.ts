import type { EvolutionOpName } from "./types"

/**
 * Single source of truth for the shape of every evolution op. The structural validator and
 * the LLM capability catalog are both generated from this table, so they cannot drift.
 */
export type OpFieldKind = "string" | "value" | "object" | "path" | "index"

export interface OpField {
  kind: OpFieldKind
  required: boolean
  doc: string
}

export interface OpSpec {
  target: "declarative" | "builtin"
  doc: string
  fields: Record<string, OpField>
}

const req = (kind: OpFieldKind, doc: string): OpField => ({ kind, required: true, doc })
const opt = (kind: OpFieldKind, doc: string): OpField => ({ kind, required: false, doc })

export const MAX_EVOLUTION_OPS = 40
export const MAX_SUMMARY_LENGTH = 200

export const OP_SPECS: Record<EvolutionOpName, OpSpec> = {
  "set-parameter": {
    target: "declarative",
    doc: "Set the current value of a declared parameter (type and min/max are enforced).",
    fields: { key: req("string", "parameter key"), value: req("value", "number|string|boolean") },
  },
  "add-parameter": {
    target: "declarative",
    doc: "Declare a new parameter (writable numbers need min and max). `value` defaults to parameter.default.",
    fields: {
      parameter: req("object", "ParameterDef {key,type,label?,default?,min?,max?,unit?,writable?}"),
      value: opt("value", "initial value"),
    },
  },
  "update-parameter": {
    target: "declarative",
    doc: "Change parameter metadata. In patch, null removes an optional field.",
    fields: {
      key: req("string", "parameter key"),
      patch: req("object", "{label?,unit?,min?,max?,default?,writable?}"),
    },
  },
  "remove-parameter": {
    target: "declarative",
    doc: "Remove a parameter (fails while an expression still reads it).",
    fields: { key: req("string", "parameter key") },
  },
  "add-state": {
    target: "declarative",
    doc: "Add a state. Add transitions separately to make it reachable.",
    fields: { state: req("object", "{id,label}") },
  },
  "update-state": {
    target: "declarative",
    doc: "Rename a state label (ids never change).",
    fields: { id: req("string", "state id"), label: opt("string", "new label") },
  },
  "remove-state": {
    target: "declarative",
    doc: "Remove a state. Fails while it is the initial state or any transition uses it.",
    fields: { id: req("string", "state id") },
  },
  "set-initial-state": {
    target: "declarative",
    doc: "Change initial.state (used by reset and when the current state disappears).",
    fields: { id: req("string", "state id") },
  },
  "add-event": {
    target: "declarative",
    doc: "Declare an event.",
    fields: { event: req("object", "{id,label}") },
  },
  "remove-event": {
    target: "declarative",
    doc: "Remove an event. Fails while a transition, behavior, timer or scene click uses it.",
    fields: { id: req("string", "event id") },
  },
  "add-transition": {
    target: "declarative",
    doc: "Add a transition; give it an id so it can be edited later.",
    fields: { transition: req("object", "{id?,from,event,to,when?,actions?}") },
  },
  "update-transition": {
    target: "declarative",
    doc: "Edit a transition found by id. In patch, null removes when/actions.",
    fields: {
      id: req("string", "transition id"),
      patch: req("object", "{from?,event?,to?,when?,actions?}"),
    },
  },
  "remove-transition": {
    target: "declarative",
    doc: "Remove a transition found by id.",
    fields: { id: req("string", "transition id") },
  },
  "add-computed": {
    target: "declarative",
    doc: "Add a computed value (expression over parameters, variables, other computed values).",
    fields: { computed: req("object", "{key,type,label?,expr}") },
  },
  "update-computed": {
    target: "declarative",
    doc: "Edit a computed value found by key.",
    fields: {
      key: req("string", "computed key"),
      patch: req("object", "{label?,type?,expr?}"),
    },
  },
  "remove-computed": {
    target: "declarative",
    doc: "Remove a computed value (fails while an expression still reads it).",
    fields: { key: req("string", "computed key") },
  },
  "add-behavior": {
    target: "declarative",
    doc: "Add an Inspector behavior bound to an event (or $pause/$resume/$reset).",
    fields: { behavior: req("object", "{id,label,event}") },
  },
  "update-behavior": {
    target: "declarative",
    doc: "Edit a behavior found by id.",
    fields: { id: req("string", "behavior id"), patch: req("object", "{label?,event?}") },
  },
  "remove-behavior": {
    target: "declarative",
    doc: "Remove a behavior found by id.",
    fields: { id: req("string", "behavior id") },
  },
  "add-timer": {
    target: "declarative",
    doc: "Add a timer (after | every, optional while, pauseAware).",
    fields: { timer: req("object", "{id,event,after?|every?,while?,pauseAware?}") },
  },
  "update-timer": {
    target: "declarative",
    doc: "Edit a timer found by id. In patch, null removes every/after/while/pauseAware.",
    fields: {
      id: req("string", "timer id"),
      patch: req("object", "{event?,every?,after?,while?,pauseAware?}"),
    },
  },
  "remove-timer": {
    target: "declarative",
    doc: "Remove a timer found by id.",
    fields: { id: req("string", "timer id") },
  },
  "update-presentation": {
    target: "declarative",
    doc: "Replace the whole scene. Prefer granular scene-node ops; use this only for full redesigns.",
    fields: { scene: req("object", "SvgNode (root type svg)") },
  },
  "add-scene-node": {
    target: "declarative",
    doc: "Insert a scene node under the node at parentPath (child indices from the root; [] is the root).",
    fields: {
      parentPath: req("path", "number[]"),
      index: opt("index", "insert position, default append"),
      node: req("object", "SvgNode"),
    },
  },
  "update-scene-node": {
    target: "declarative",
    doc: "Merge changes into the scene node at path. In patch.attrs/style/bindings a null value removes the key; when/on/text accept null to remove.",
    fields: {
      path: req("path", "number[]"),
      patch: req("object", "{attrs?,style?,bindings?,when?,on?,text?}"),
    },
  },
  "remove-scene-node": {
    target: "declarative",
    doc: "Remove the scene node at path (the root cannot be removed).",
    fields: { path: req("path", "number[] (non-empty)") },
  },
  "set-property": {
    target: "builtin",
    doc: "Set an evolvable property of a built-in object (see the per-type list); same limits as the Inspector.",
    fields: { key: req("string", "property key"), value: req("value", "number|string|boolean") },
  },
}

export const EVOLUTION_OP_NAMES = Object.keys(OP_SPECS) as EvolutionOpName[]

export function isEvolutionOpName(value: unknown): value is EvolutionOpName {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(OP_SPECS, value)
}
