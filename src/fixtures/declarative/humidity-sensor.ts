import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

const c = (value: Value): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })

/**
 * Humidity sensor for composition demos.
 * Output is the writable `humidity` parameter (Inspector / data source for controllers).
 */
export const HUMIDITY_SENSOR_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "humidity-sensor",
  metadata: {
    name: "湿度传感器",
    description: "输出当前相对湿度（%）。可在 Inspector 中调节，供湿度控制器读取。",
    category: "sensor",
  },
  parameters: [
    {
      key: "humidity",
      type: "number",
      label: "相对湿度",
      default: 50,
      min: 0,
      max: 100,
      unit: "%",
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
          text: c("湿度 %"),
        },
        {
          type: "text",
          attrs: {
            x: 100,
            y: 100,
            "text-anchor": "middle",
            "font-size": 36,
            "font-family": "ui-monospace, monospace",
            fill: "#67e8f9",
          },
          text: v("humidity"),
        },
      ],
    },
  },
}
