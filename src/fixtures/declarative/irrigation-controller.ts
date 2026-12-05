import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const gt = (left: Expr, right: Expr): Expr => ({ op: "gt", left, right })
const lt = (left: Expr, right: Expr): Expr => ({ op: "lt", left, right })

/**
 * Irrigation controller with hysteresis: humidity < low → irrigate on; humidity > high → off.
 * Humidity is written via Data Binding into variable `humidity`.
 * Command is currentState (`off` | `on`) for Control Binding.
 */
export const IRRIGATION_CONTROLLER_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "irrigation-controller",
  metadata: {
    name: "灌溉控制器",
    description: "根据湿度滞回控制灌溉：低于下限开启，高于上限关闭。",
    category: "controller",
  },
  parameters: [
    {
      key: "lowThreshold",
      type: "number",
      label: "开启阈值",
      default: 40,
      min: 5,
      max: 80,
      unit: "%",
      writable: true,
    },
    {
      key: "highThreshold",
      type: "number",
      label: "关闭阈值",
      default: 60,
      min: 10,
      max: 95,
      unit: "%",
      writable: true,
    },
  ],
  variables: [{ key: "humidity", type: "number", label: "当前湿度" }],
  states: [
    { id: "off", label: "灌溉关" },
    { id: "on", label: "灌溉开" },
  ],
  initial: { state: "off", variables: { humidity: 50 }, running: true },
  computed: [
    {
      key: "commandLabel",
      type: "string",
      label: "指令",
      expr: {
        op: "if",
        cond: { op: "eq", left: v("currentState"), right: c("on") },
        then: c("ON"),
        else: c("OFF"),
      },
    },
  ],
  events: [{ id: "sample", label: "采样" }],
  transitions: [
    {
      id: "offToOn",
      from: "off",
      event: "sample",
      to: "on",
      when: lt(v("humidity"), v("lowThreshold")),
    },
    {
      id: "onToOff",
      from: "on",
      event: "sample",
      to: "off",
      when: gt(v("humidity"), v("highThreshold")),
    },
  ],
  behaviors: [
    { id: "pause", label: "暂停", event: "$pause" },
    { id: "resume", label: "继续", event: "$resume" },
    { id: "reset", label: "重置", event: "$reset" },
  ],
  timers: [{ id: "sampleTimer", event: "sample", every: c(0.25) }],
  presentation: {
    scene: {
      type: "svg",
      attrs: { viewBox: "0 0 220 150" },
      children: [
        {
          type: "rect",
          attrs: { x: 16, y: 16, width: 188, height: 118, rx: 12, fill: "#111827" },
        },
        {
          type: "text",
          attrs: { x: 110, y: 48, "text-anchor": "middle", "font-size": 13, fill: "#94a3b8" },
          text: c("灌溉控制器"),
        },
        {
          type: "text",
          attrs: {
            x: 110,
            y: 88,
            "text-anchor": "middle",
            "font-size": 28,
            "font-family": "ui-monospace, monospace",
            fill: "#38bdf8",
          },
          text: v("humidity"),
        },
        {
          type: "text",
          attrs: {
            x: 110,
            y: 118,
            "text-anchor": "middle",
            "font-size": 18,
            "font-family": "ui-monospace, monospace",
            fill: "#a3e635",
          },
          text: v("commandLabel"),
        },
      ],
    },
  },
}
