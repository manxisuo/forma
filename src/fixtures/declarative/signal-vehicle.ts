import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const eq = (left: Expr, right: Expr): Expr => ({ op: "eq", left, right })
const cond = (test: Expr, then: Expr, otherwise: Expr): Expr => ({
  op: "if",
  cond: test,
  then,
  else: otherwise,
})
const inState = (id: string): Expr => eq(v("currentState"), c(id))

/**
 * Minimal vehicle that reacts to traffic-signal events (Composition Event Binding).
 */
export const SIGNAL_VEHICLE_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "signal-vehicle",
  metadata: {
    name: "信号车辆",
    description: "接收 go / stop / caution 事件，切换 idle / moving / braking。",
    category: "state-machine",
  },
  parameters: [],
  variables: [{ key: "trips", type: "number", label: "通行次数" }],
  states: [
    { id: "idle", label: "待命" },
    { id: "moving", label: "行驶" },
    { id: "braking", label: "减速" },
  ],
  initial: { state: "idle", variables: { trips: 0 }, running: true },
  computed: [
    {
      key: "statusLabel",
      type: "string",
      label: "状态",
      expr: cond(inState("moving"), c("行驶中"), cond(inState("braking"), c("减速中"), c("待命"))),
    },
    {
      key: "bodyFill",
      type: "string",
      label: "车身色",
      expr: cond(
        inState("moving"),
        c("#22c55e"),
        cond(inState("braking"), c("#f59e0b"), c("#94a3b8")),
      ),
    },
  ],
  events: [
    { id: "go", label: "绿灯通行" },
    { id: "stop", label: "红灯停车" },
    { id: "caution", label: "黄灯减速" },
  ],
  transitions: [
    {
      id: "idle-go",
      from: "idle",
      event: "go",
      to: "moving",
      actions: [{ op: "inc", path: "trips" }],
    },
    {
      id: "brake-go",
      from: "braking",
      event: "go",
      to: "moving",
      actions: [{ op: "inc", path: "trips" }],
    },
    { id: "move-go", from: "moving", event: "go", to: "moving" },
    { id: "idle-stop", from: "idle", event: "stop", to: "idle" },
    { id: "move-stop", from: "moving", event: "stop", to: "idle" },
    { id: "brake-stop", from: "braking", event: "stop", to: "idle" },
    { id: "idle-caution", from: "idle", event: "caution", to: "braking" },
    { id: "move-caution", from: "moving", event: "caution", to: "braking" },
    { id: "brake-caution", from: "braking", event: "caution", to: "braking" },
  ],
  behaviors: [
    { id: "pause", label: "暂停", event: "$pause" },
    { id: "resume", label: "继续", event: "$resume" },
    { id: "reset", label: "重置", event: "$reset" },
    { id: "go", label: "通行", event: "go" },
    { id: "stop", label: "停车", event: "stop" },
  ],
  timers: [],
  presentation: {
    scene: {
      type: "svg",
      attrs: { viewBox: "0 0 240 140" },
      children: [
        {
          type: "rect",
          attrs: { x: 40, y: 50, width: 160, height: 50, rx: 10 },
          bindings: { fill: v("bodyFill") },
        },
        {
          type: "circle",
          attrs: { cx: 70, cy: 105, r: 12, fill: "#1f2937" },
        },
        {
          type: "circle",
          attrs: { cx: 170, cy: 105, r: 12, fill: "#1f2937" },
        },
        {
          type: "text",
          attrs: {
            x: 120,
            y: 82,
            "text-anchor": "middle",
            "font-size": 16,
            fill: "#0f172a",
            "font-weight": "600",
          },
          text: v("statusLabel"),
        },
      ],
    },
  },
}
