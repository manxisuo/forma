import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })

/**
 * Lightweight declarative oscillator for Composition Data Binding demos.
 * position = amplitude * sin(omega * elapsedInState)
 */
export const SPRING_OSCILLATOR_LITE_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "spring-oscillator-lite",
  metadata: {
    name: "弹簧振子（轻量）",
    description: "用 elapsedInState 驱动的简谐运动，输出 position 供 Data Binding。",
    category: "motion",
  },
  parameters: [
    {
      key: "amplitude",
      type: "number",
      label: "振幅",
      default: 40,
      min: 5,
      max: 80,
      writable: true,
    },
    {
      key: "omega",
      type: "number",
      label: "角频率",
      default: 1.5,
      min: 0.2,
      max: 6,
      writable: true,
    },
  ],
  variables: [],
  states: [{ id: "swing", label: "摆动" }],
  initial: { state: "swing", variables: {}, running: true },
  computed: [
    {
      key: "position",
      type: "number",
      label: "位置",
      expr: {
        op: "mul",
        args: [
          v("amplitude"),
          {
            op: "call",
            name: "sin",
            args: [{ op: "mul", args: [v("omega"), v("elapsedInState")] }],
          },
        ],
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
      attrs: { viewBox: "0 0 240 160" },
      children: [
        {
          type: "line",
          attrs: { x1: 120, y1: 10, x2: 120, y2: 40, stroke: "#6b7280", "stroke-width": 2 },
        },
        {
          type: "circle",
          attrs: { cy: 90, r: 18, fill: "#38bdf8" },
          bindings: {
            cx: { op: "add", args: [c(120), v("position")] },
          },
        },
        {
          type: "text",
          attrs: {
            x: 120,
            y: 145,
            "text-anchor": "middle",
            "font-size": 14,
            fill: "#4b5563",
          },
          text: v("position"),
        },
      ],
    },
  },
}
