import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })

/**
 * Temperature sensor for composition demos.
 * Output is the writable `temperature` parameter (adjust in Inspector to exercise control rules).
 */
export const TEMPERATURE_SENSOR_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "temperature-sensor",
  metadata: {
    name: "温度传感器",
    description: "输出当前温度（℃）。可在 Inspector 中调节，供温控器读取。",
    category: "sensor",
  },
  parameters: [
    {
      key: "temperature",
      type: "number",
      label: "温度",
      default: 28,
      min: 0,
      max: 50,
      unit: "℃",
      writable: true,
    },
  ],
  variables: [],
  states: [{ id: "sensing", label: "传感中" }],
  initial: { state: "sensing", variables: {}, running: true },
  computed: [],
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
      attrs: { viewBox: "0 0 200 140" },
      children: [
        {
          type: "rect",
          attrs: { x: 20, y: 20, width: 160, height: 100, rx: 12, fill: "#0f172a" },
        },
        {
          type: "text",
          attrs: {
            x: 100,
            y: 60,
            "text-anchor": "middle",
            "font-size": 14,
            fill: "#94a3b8",
          },
          text: c("温度 ℃"),
        },
        {
          type: "text",
          attrs: {
            x: 100,
            y: 100,
            "text-anchor": "middle",
            "font-size": 36,
            "font-family": "ui-monospace, monospace",
            fill: "#fbbf24",
          },
          text: v("temperature"),
        },
      ],
    },
  },
}
