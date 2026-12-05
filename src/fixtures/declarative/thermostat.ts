import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })
const gt = (left: Expr, right: Expr): Expr => ({ op: "gt", left, right })
const lt = (left: Expr, right: Expr): Expr => ({ op: "lt", left, right })

/**
 * Thermostat with hysteresis: temp > high → fan-on; temp < low → fan-off.
 * Temperature is written via Data Binding into variable `temperature`.
 * Fan command is the current state id (`fan-off` | `fan-on`) for Control Binding.
 */
export const THERMOSTAT_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "thermostat",
  metadata: {
    name: "温控器",
    description: "根据温度滞回控制风扇：超过上限开启，低于下限关闭。",
    category: "controller",
  },
  parameters: [
    {
      key: "highThreshold",
      type: "number",
      label: "开启阈值",
      default: 30,
      min: 10,
      max: 45,
      unit: "℃",
      writable: true,
    },
    {
      key: "lowThreshold",
      type: "number",
      label: "关闭阈值",
      default: 26,
      min: 5,
      max: 40,
      unit: "℃",
      writable: true,
    },
  ],
  variables: [{ key: "temperature", type: "number", label: "当前温度" }],
  states: [
    { id: "off", label: "风扇关" },
    { id: "on", label: "风扇开" },
  ],
  initial: { state: "off", variables: { temperature: 28 }, running: true },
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
      when: gt(v("temperature"), v("highThreshold")),
    },
    {
      id: "onToOff",
      from: "on",
      event: "sample",
      to: "off",
      when: lt(v("temperature"), v("lowThreshold")),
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
          text: c("温控器"),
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
          text: v("temperature"),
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
