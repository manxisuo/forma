import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const eq = (left: Expr, right: Expr): Expr => ({ op: "eq", left, right })

/** On/off irrigation actuator controlled via force-state from an irrigation controller. */
export const IRRIGATION_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "irrigation",
  metadata: {
    name: "灌溉系统",
    description: "开/关灌溉。组合内由灌溉控制器通过 Control Binding 强制状态。",
    category: "actuator",
  },
  parameters: [],
  variables: [],
  states: [
    { id: "off", label: "关闭" },
    { id: "on", label: "浇水" },
  ],
  initial: { state: "off", variables: {}, running: true },
  computed: [
    {
      key: "statusLabel",
      type: "string",
      label: "状态",
      expr: {
        op: "if",
        cond: eq(v("currentState"), c("on")),
        then: c("WATERING"),
        else: c("IDLE"),
      },
    },
    {
      key: "waterColor",
      type: "string",
      label: "水色",
      expr: {
        op: "if",
        cond: eq(v("currentState"), c("on")),
        then: c("#38bdf8"),
        else: c("#64748b"),
      },
    },
  ],
  events: [],
  transitions: [],
  behaviors: [
    { id: "pause", label: "暂停", event: "$pause" },
    { id: "resume", label: "继续", event: "$resume" },
    { id: "reset", label: "重置", event: "$reset" },
  ],
  timers: [],
  presentation: {
    scene: {
      type: "svg",
      attrs: { viewBox: "0 0 180 140" },
      children: [
        {
          type: "rect",
          attrs: { x: 20, y: 20, width: 140, height: 100, rx: 12, fill: "#0f172a" },
        },
        {
          type: "path",
          attrs: {
            d: "M90 40 C78 58 70 70 70 82 C70 94 79 102 90 102 C101 102 110 94 110 82 C110 70 102 58 90 40 Z",
            "stroke-width": 2,
            stroke: "#1e293b",
          },
          bindings: { fill: v("waterColor") },
        },
        {
          type: "text",
          attrs: {
            x: 90,
            y: 122,
            "text-anchor": "middle",
            "font-size": 14,
            "font-family": "ui-monospace, monospace",
            fill: "#e2e8f0",
          },
          text: v("statusLabel"),
        },
      ],
    },
  },
}
