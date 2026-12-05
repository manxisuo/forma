import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const eq = (left: Expr, right: Expr): Expr => ({ op: "eq", left, right })

/** Simple on/off fan controlled via force-state from a thermostat. */
export const FAN_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "fan",
  metadata: {
    name: "风扇",
    description: "开/关风扇。组合内由温控器通过 Control Binding 强制状态。",
    category: "actuator",
  },
  parameters: [],
  variables: [],
  states: [
    { id: "off", label: "关闭" },
    { id: "on", label: "运行" },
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
        then: c("RUNNING"),
        else: c("STOPPED"),
      },
    },
    {
      key: "bladeColor",
      type: "string",
      label: "叶片色",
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
          type: "circle",
          attrs: { cx: 90, cy: 65, r: 28, fill: "none", "stroke-width": 6 },
          bindings: { stroke: v("bladeColor") },
        },
        {
          type: "text",
          attrs: {
            x: 90,
            y: 110,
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
