import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })

/** Minimal declarative readout — value is written by Data Binding. */
export const NUMBER_DISPLAY_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "number-display",
  metadata: {
    name: "数值显示器",
    description: "显示外部写入的数值（用于 Composition Data Binding）。",
    category: "display",
  },
  parameters: [],
  variables: [{ key: "value", type: "number", label: "显示值" }],
  states: [{ id: "idle", label: "空闲" }],
  initial: { state: "idle", variables: { value: 0 }, running: true },
  computed: [
    {
      key: "absValue",
      type: "number",
      label: "绝对值",
      expr: { op: "call", name: "abs", args: [v("value")] },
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
      attrs: { viewBox: "0 0 240 140" },
      children: [
        {
          type: "rect",
          attrs: { x: 20, y: 30, width: 200, height: 80, rx: 12, fill: "#111827" },
        },
        {
          type: "text",
          attrs: {
            x: 120,
            y: 82,
            "text-anchor": "middle",
            "font-size": 36,
            "font-family": "ui-monospace, monospace",
            fill: "#86efac",
          },
          text: v("value"),
        },
        {
          type: "text",
          attrs: {
            x: 120,
            y: 120,
            "text-anchor": "middle",
            "font-size": 12,
            fill: "#9ca3af",
          },
          text: c("value"),
        },
      ],
    },
  },
}
