import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const eq = (left: Expr, right: Expr): Expr => ({ op: "eq", left, right })

/** On/off humidifier controlled via force-state from a humidity controller. */
export const HUMIDIFIER_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "humidifier",
  metadata: {
    name: "加湿器",
    description: "开/关加湿器。组合内由湿度控制器通过 Control Binding 强制状态。",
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
      key: "mistColor",
      type: "string",
      label: "雾气色",
      expr: {
        op: "if",
        cond: eq(v("currentState"), c("on")),
        then: c("#67e8f9"),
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
          attrs: { cx: 90, cy: 62, r: 22, fill: "none", "stroke-width": 5 },
          bindings: { stroke: v("mistColor") },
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
