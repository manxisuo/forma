import type { DeclarativeObjectDefinition, Expr, SvgNode, Value } from "@/core/declarative/types"
import type { PropertyDef } from "@/core/object/descriptor"
import type { BuiltinSnapshot, DeclarativeSnapshot, ObjectSnapshot } from "./types"

/**
 * Structured diff between two object snapshots. Machine-readable (sections / entries) and
 * human-readable (labels, before/after strings) at the same time; the UI renders sections,
 * never a raw JSON diff.
 */
export type DiffChangeKind = "added" | "removed" | "modified"

export type DiffSectionId =
  | "parameters"
  | "states"
  | "events"
  | "transitions"
  | "computed"
  | "behaviors"
  | "timers"
  | "presentation"
  | "properties"

export interface DiffEntry {
  kind: DiffChangeKind
  /** Stable key inside the section (parameter key, state id, scene path, ...). */
  id: string
  label: string
  before?: string
  after?: string
  /** Extra per-field lines (e.g. `max: 60 → 90`). */
  details: string[]
}

export interface DiffSection {
  id: DiffSectionId
  title: string
  entries: DiffEntry[]
}

export interface ObjectDiff {
  kind: "declarative" | "builtin"
  sections: DiffSection[]
  changeCount: number
  /** One line per change, ready for history / logs. */
  summary: string[]
}

const SECTION_TITLES: Record<DiffSectionId, string> = {
  parameters: "参数",
  states: "状态",
  events: "事件",
  transitions: "转移",
  computed: "计算量",
  behaviors: "行为",
  timers: "定时器",
  presentation: "场景（SVG）",
  properties: "属性",
}

const MAX_SCENE_ENTRIES = 30

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

export function formatExpr(expr: Expr | undefined, limit = 90): string {
  if (!expr) return "—"
  const text = exprText(expr)
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

const INFIX: Record<string, string> = {
  add: "+",
  sub: "-",
  mul: "*",
  div: "/",
  mod: "%",
  eq: "==",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  and: "&&",
  or: "||",
}

function exprText(expr: Expr): string {
  switch (expr.op) {
    case "const":
      return typeof expr.value === "string" ? JSON.stringify(expr.value) : String(expr.value)
    case "var":
      return expr.name
    case "neg":
      return `-${exprText(expr.arg)}`
    case "not":
      return `!${exprText(expr.arg)}`
    case "if":
      return `if ${exprText(expr.cond)} then ${exprText(expr.then)} else ${exprText(expr.else)}`
    case "call":
      return `${expr.name}(${expr.args.map(exprText).join(", ")})`
    case "eq":
    case "neq":
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return `(${exprText(expr.left)} ${INFIX[expr.op]} ${exprText(expr.right)})`
    default:
      return `(${expr.args.map(exprText).join(` ${INFIX[expr.op]} `)})`
  }
}

function fmt(value: unknown): string {
  if (value === undefined) return "—"
  if (typeof value === "string") return value
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

type Keyed<T> = Array<{ key: string; item: T }>

/** Generic keyed collection diff: added / removed / modified (through `compare`). */
function diffCollection<T>(
  before: Keyed<T>,
  after: Keyed<T>,
  label: (key: string, item: T) => string,
  describe: (item: T) => string,
  compare: (a: T, b: T) => { before?: string; after?: string; details: string[] } | undefined,
): DiffEntry[] {
  const entries: DiffEntry[] = []
  const beforeMap = new Map(before.map((e) => [e.key, e.item]))
  const afterMap = new Map(after.map((e) => [e.key, e.item]))
  for (const { key, item } of after) {
    if (!beforeMap.has(key)) {
      entries.push({
        kind: "added",
        id: key,
        label: label(key, item),
        after: describe(item),
        details: [],
      })
    }
  }
  for (const { key, item } of before) {
    const next = afterMap.get(key)
    if (next === undefined) {
      entries.push({
        kind: "removed",
        id: key,
        label: label(key, item),
        before: describe(item),
        details: [],
      })
      continue
    }
    const changed = compare(item, next)
    if (changed) entries.push({ kind: "modified", id: key, label: label(key, next), ...changed })
  }
  return entries
}

function fieldChanges<T extends object>(
  a: T,
  b: T,
  fields: Array<[keyof T & string, string, ((value: unknown) => string)?]>,
): string[] {
  const lines: string[] = []
  for (const [key, name, show] of fields) {
    const x = (a as Record<string, unknown>)[key]
    const y = (b as Record<string, unknown>)[key]
    if (!same(x, y)) {
      const f = show ?? fmt
      lines.push(`${name}: ${f(x)} → ${f(y)}`)
    }
  }
  return lines
}

const showExpr = (value: unknown) => formatExpr(value as Expr | undefined)

// ---------------------------------------------------------------------------
// Declarative sections
// ---------------------------------------------------------------------------

function paramText(value: Value | undefined, unit?: string): string {
  return `${fmt(value)}${unit ? ` ${unit}` : ""}`
}

function diffParameters(a: DeclarativeSnapshot, b: DeclarativeSnapshot): DiffEntry[] {
  const A = a.definition
  const B = b.definition
  const byKey = (def: DeclarativeObjectDefinition) =>
    def.parameters.map((item) => ({ key: item.key, item }))
  const aValues = a.parameters
  const bValues = b.parameters
  const entries: DiffEntry[] = []
  const afterKeys = new Map(byKey(B).map((e) => [e.key, e.item]))
  const beforeKeys = new Map(byKey(A).map((e) => [e.key, e.item]))
  const labelOf = (key: string, item?: { label?: string }) =>
    item?.label && item.label !== key ? `${item.label}（${key}）` : key

  for (const [key, item] of afterKeys) {
    if (!beforeKeys.has(key)) {
      entries.push({
        kind: "added",
        id: key,
        label: labelOf(key, item),
        after: paramText(bValues[key], item.unit),
        details: [
          `类型 ${item.type}${item.min !== undefined && item.max !== undefined ? `，范围 ${item.min}..${item.max}` : ""}`,
        ],
      })
    }
  }
  for (const [key, old] of beforeKeys) {
    const next = afterKeys.get(key)
    if (!next) {
      entries.push({
        kind: "removed",
        id: key,
        label: labelOf(key, old),
        before: paramText(aValues[key], old.unit),
        details: [],
      })
      continue
    }
    const valueChanged = !same(aValues[key], bValues[key])
    const details = fieldChanges(old, next, [
      ["label", "名称"],
      ["unit", "单位"],
      ["min", "min"],
      ["max", "max"],
      ["default", "默认值"],
      ["writable", "可写"],
    ])
    if (valueChanged || details.length) {
      entries.push({
        kind: "modified",
        id: key,
        label: labelOf(key, next),
        before: paramText(aValues[key], old.unit),
        after: paramText(bValues[key], next.unit),
        details,
      })
    }
  }
  return entries
}

function diffStates(A: DeclarativeObjectDefinition, B: DeclarativeObjectDefinition): DiffEntry[] {
  const entries = diffCollection(
    A.states.map((item) => ({ key: item.id, item })),
    B.states.map((item) => ({ key: item.id, item })),
    (key, item) => `${item.label}（${key}）`,
    (item) => item.label,
    (a, b) => (a.label === b.label ? undefined : { before: a.label, after: b.label, details: [] }),
  )
  if (A.initial.state !== B.initial.state) {
    entries.push({
      kind: "modified",
      id: "initial.state",
      label: "初始状态",
      before: A.initial.state,
      after: B.initial.state,
      details: [],
    })
  }
  return entries
}

function transitionKey(t: DeclarativeObjectDefinition["transitions"][number]): string {
  return t.id ?? `${t.from}|${t.event}|${t.to}`
}

function transitionText(t: DeclarativeObjectDefinition["transitions"][number]): string {
  return `${t.from} --${t.event}--> ${t.to}${t.when ? ` when ${formatExpr(t.when, 50)}` : ""}${t.actions?.length ? `（${t.actions.length} 个动作）` : ""}`
}

function diffTransitions(
  A: DeclarativeObjectDefinition,
  B: DeclarativeObjectDefinition,
): DiffEntry[] {
  return diffCollection(
    A.transitions.map((item) => ({ key: transitionKey(item), item })),
    B.transitions.map((item) => ({ key: transitionKey(item), item })),
    (key, item) => item.id ?? `${item.from} → ${item.to}`,
    transitionText,
    (a, b) => {
      if (same(a, b)) return undefined
      const details = fieldChanges(a, b, [
        ["from", "from"],
        ["event", "event"],
        ["to", "to"],
        ["when", "条件", showExpr],
        ["actions", "动作", (value) => `${(value as unknown[] | undefined)?.length ?? 0} 个`],
      ])
      return { before: transitionText(a), after: transitionText(b), details }
    },
  )
}

function diffSimple<T extends { label?: string }>(
  a: Keyed<T>,
  b: Keyed<T>,
  describe: (item: T) => string,
  fields: Array<[keyof T & string, string, ((value: unknown) => string)?]>,
): DiffEntry[] {
  return diffCollection(
    a,
    b,
    (key, item) => (item.label && item.label !== key ? `${item.label}（${key}）` : key),
    describe,
    (x, y) => {
      if (same(x, y)) return undefined
      return { before: describe(x), after: describe(y), details: fieldChanges(x, y, fields) }
    },
  )
}

function timerText(t: NonNullable<DeclarativeObjectDefinition["timers"]>[number]): string {
  const parts = [`→ ${t.event}`]
  if (t.after) parts.push(`after ${formatExpr(t.after, 40)}`)
  if (t.every) parts.push(`every ${formatExpr(t.every, 40)}`)
  if (t.while) parts.push(`while ${formatExpr(t.while, 40)}`)
  if (t.pauseAware === false) parts.push("不随暂停停止")
  return parts.join(" ")
}

// ---------------------------------------------------------------------------
// Presentation
// ---------------------------------------------------------------------------

interface FlatNode {
  type: string
  body: Record<string, unknown>
}

function flattenScene(root: SvgNode): Map<string, FlatNode> {
  const out = new Map<string, FlatNode>()
  const visit = (node: SvgNode, path: number[]) => {
    const { children, ...rest } = node
    out.set(path.join(","), { type: node.type, body: rest as Record<string, unknown> })
    children?.forEach((child, index) => visit(child, [...path, index]))
  }
  visit(root, [])
  return out
}

function countBindings(nodes: Map<string, FlatNode>): number {
  let total = 0
  for (const node of nodes.values()) {
    total += Object.keys((node.body.bindings as object | undefined) ?? {}).length
    if (node.body.when !== undefined) total += 1
    if (typeof node.body.text === "object") total += 1
  }
  return total
}

function nodeChangeLines(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const lines: string[] = []
  for (const group of ["attrs", "style", "bindings"] as const) {
    const x = (a[group] ?? {}) as Record<string, unknown>
    const y = (b[group] ?? {}) as Record<string, unknown>
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (same(x[key], y[key])) continue
      if (group === "bindings") {
        lines.push(
          x[key] === undefined
            ? `新增绑定 ${key} = ${formatExpr(y[key] as Expr)}`
            : y[key] === undefined
              ? `移除绑定 ${key}`
              : `绑定 ${key} 改变：${formatExpr(x[key] as Expr, 60)} → ${formatExpr(y[key] as Expr, 60)}`,
        )
      } else {
        lines.push(`${group}.${key}: ${fmt(x[key])} → ${fmt(y[key])}`)
      }
    }
  }
  for (const key of ["when", "on", "text"] as const) {
    if (!same(a[key], b[key])) {
      const show = (v: unknown) =>
        typeof v === "object" && v !== null && "op" in v ? formatExpr(v as Expr, 60) : fmt(v)
      lines.push(`${key}: ${show(a[key])} → ${show(b[key])}`)
    }
  }
  return lines
}

function diffPresentation(
  A: DeclarativeObjectDefinition,
  B: DeclarativeObjectDefinition,
): DiffEntry[] {
  if (same(A.presentation, B.presentation)) return []
  const before = flattenScene(A.presentation.scene)
  const after = flattenScene(B.presentation.scene)
  const entries: DiffEntry[] = []

  if (before.size !== after.size) {
    entries.push({
      kind: "modified",
      id: "node-count",
      label: "场景节点数",
      before: String(before.size),
      after: String(after.size),
      details: [],
    })
  }
  const bBefore = countBindings(before)
  const bAfter = countBindings(after)
  if (bBefore !== bAfter) {
    entries.push({
      kind: "modified",
      id: "binding-count",
      label: "场景绑定数",
      before: String(bBefore),
      after: String(bAfter),
      details: [],
    })
  }

  const nodeEntries: DiffEntry[] = []
  for (const [path, node] of after) {
    const old = before.get(path)
    if (!old) {
      nodeEntries.push({
        kind: "added",
        id: `node:${path || "root"}`,
        label: `节点 [${path}] ${node.type}`,
        details: [],
      })
    } else if (!same(old, node)) {
      const lines = old.type !== node.type ? [`type: ${old.type} → ${node.type}`] : []
      nodeEntries.push({
        kind: "modified",
        id: `node:${path || "root"}`,
        label: `节点 [${path}] ${node.type}`,
        details: [...lines, ...nodeChangeLines(old.body, node.body)],
      })
    }
  }
  for (const [path, node] of before) {
    if (!after.has(path)) {
      nodeEntries.push({
        kind: "removed",
        id: `node:${path || "root"}`,
        label: `节点 [${path}] ${node.type}`,
        details: [],
      })
    }
  }
  if (nodeEntries.length > MAX_SCENE_ENTRIES) {
    const hidden = nodeEntries.length - MAX_SCENE_ENTRIES
    nodeEntries.length = MAX_SCENE_ENTRIES
    nodeEntries.push({
      kind: "modified",
      id: "more",
      label: `…另有 ${hidden} 处节点变化未列出`,
      details: [],
    })
  }
  return [...entries, ...nodeEntries]
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function section(id: DiffSectionId, entries: DiffEntry[]): DiffSection {
  return { id, title: SECTION_TITLES[id], entries }
}

function diffDeclarative(a: DeclarativeSnapshot, b: DeclarativeSnapshot): DiffSection[] {
  const A = a.definition
  const B = b.definition
  return [
    section("parameters", diffParameters(a, b)),
    section("states", diffStates(A, B)),
    section(
      "events",
      diffSimple(
        A.events.map((item) => ({ key: item.id, item })),
        B.events.map((item) => ({ key: item.id, item })),
        (item) => item.label,
        [["label", "名称"]],
      ),
    ),
    section("transitions", diffTransitions(A, B)),
    section(
      "computed",
      diffSimple(
        A.computed.map((item) => ({ key: item.key, item })),
        B.computed.map((item) => ({ key: item.key, item })),
        (item) => `${item.type} = ${formatExpr(item.expr, 70)}`,
        [
          ["label", "名称"],
          ["type", "类型"],
          ["expr", "表达式", showExpr],
        ],
      ),
    ),
    section(
      "behaviors",
      diffSimple(
        A.behaviors.map((item) => ({ key: item.id, item })),
        B.behaviors.map((item) => ({ key: item.id, item })),
        (item) => `${item.label} → ${item.event}`,
        [
          ["label", "名称"],
          ["event", "事件"],
        ],
      ),
    ),
    section(
      "timers",
      diffSimple(
        (A.timers ?? []).map((item) => ({ key: item.id, item: { ...item, label: undefined } })),
        (B.timers ?? []).map((item) => ({ key: item.id, item: { ...item, label: undefined } })),
        timerText,
        [
          ["event", "事件"],
          ["after", "after", showExpr],
          ["every", "every", showExpr],
          ["while", "while", showExpr],
          ["pauseAware", "pauseAware"],
        ],
      ),
    ),
    section("presentation", diffPresentation(A, B)),
  ]
}

function diffBuiltin(a: BuiltinSnapshot, b: BuiltinSnapshot, defs: PropertyDef[]): DiffSection[] {
  const labelOf = (key: string) => {
    const def = defs.find((item) => item.key === key)
    return def ? `${def.label}（${key}）` : key
  }
  const unitOf = (key: string) => defs.find((item) => item.key === key)?.unit
  const withUnit = (key: string, value: unknown) =>
    `${fmt(value)}${unitOf(key) ? ` ${unitOf(key)}` : ""}`
  const entries: DiffEntry[] = []
  for (const key of new Set([...Object.keys(a.properties), ...Object.keys(b.properties)])) {
    if (same(a.properties[key], b.properties[key])) continue
    entries.push({
      kind: "modified",
      id: key,
      label: labelOf(key),
      before: withUnit(key, a.properties[key]),
      after: withUnit(key, b.properties[key]),
      details: [],
    })
  }
  return [section("properties", entries)]
}

function summarize(sections: DiffSection[]): string[] {
  const lines: string[] = []
  for (const sec of sections) {
    for (const entry of sec.entries) {
      const verb = entry.kind === "added" ? "新增" : entry.kind === "removed" ? "删除" : "修改"
      const change =
        entry.before !== undefined && entry.after !== undefined
          ? `：${entry.before} → ${entry.after}`
          : entry.after !== undefined
            ? `：${entry.after}`
            : ""
      lines.push(`${sec.title} ${verb} ${entry.label}${change}`)
    }
  }
  return lines
}

export interface DiffContext {
  /** Builtin only: propertyDefs for labels and units. */
  propertyDefs?: PropertyDef[]
}

export function diffSnapshots(
  before: ObjectSnapshot,
  after: ObjectSnapshot,
  context: DiffContext = {},
): ObjectDiff {
  const sections =
    before.kind === "declarative" && after.kind === "declarative"
      ? diffDeclarative(before, after)
      : before.kind === "builtin" && after.kind === "builtin"
        ? diffBuiltin(before, after, context.propertyDefs ?? [])
        : []
  const changeCount = sections.reduce((sum, item) => sum + item.entries.length, 0)
  return {
    kind: before.kind,
    sections,
    changeCount,
    summary: summarize(sections),
  }
}
