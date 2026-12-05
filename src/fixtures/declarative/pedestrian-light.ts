import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

/**
 * Second hand-authored fixture (P1): a pedestrian crossing signal. Same runtime, same scene
 * renderer and no dedicated domain model; it only exists to show the declarative runtime is not
 * shaped around the traffic light.
 */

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

/** Green figure: solid while walking, blinking (2 Hz) during the clearance phase. */
const walkFill: Expr = cond(
  inState("walk"),
  c("#22c55e"),
  cond(
    inState("flash"),
    cond(
      eq(
        {
          op: "mod",
          args: [
            { op: "call", name: "floor", args: [{ op: "mul", args: [v("elapsedInState"), c(2)] }] },
            c(2),
          ],
        },
        c(0),
      ),
      c("#22c55e"),
      c("#10361d"),
    ),
    c("#10361d"),
  ),
)

export const PEDESTRIAN_LIGHT_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "pedestrian-light",
  metadata: {
    name: "行人信号灯",
    description: "停止 → 通行 → 闪烁清空 的行人过街信号灯，各阶段时长可调。",
    category: "state-machine",
  },
  parameters: [
    {
      key: "stopDuration",
      type: "number",
      label: "停止时长",
      default: 20,
      min: 5,
      max: 60,
      unit: "s",
      writable: true,
    },
    {
      key: "walkDuration",
      type: "number",
      label: "通行时长",
      default: 12,
      min: 3,
      max: 40,
      unit: "s",
      writable: true,
    },
    {
      key: "flashDuration",
      type: "number",
      label: "闪烁时长",
      default: 5,
      min: 1,
      max: 15,
      unit: "s",
      writable: true,
    },
  ],
  variables: [{ key: "crossings", type: "number", label: "完成过街次数" }],
  states: [
    { id: "stop", label: "停止" },
    { id: "walk", label: "通行" },
    { id: "flash", label: "闪烁" },
  ],
  initial: { state: "stop", variables: { crossings: 0 }, running: true },
  computed: [
    {
      key: "duration",
      type: "number",
      label: "当前阶段时长",
      expr: cond(
        inState("stop"),
        v("stopDuration"),
        cond(inState("walk"), v("walkDuration"), v("flashDuration")),
      ),
    },
    {
      key: "remainingSeconds",
      type: "number",
      label: "倒计时",
      expr: {
        op: "call",
        name: "ceil",
        args: [
          {
            op: "call",
            name: "max",
            args: [c(0), { op: "sub", args: [v("duration"), v("elapsedInState")] }],
          },
        ],
      },
    },
    {
      key: "phaseLabel",
      type: "string",
      label: "阶段",
      expr: cond(inState("stop"), c("停止"), cond(inState("walk"), c("通行"), c("闪烁"))),
    },
  ],
  events: [{ id: "advance", label: "进入下一阶段" }],
  transitions: [
    { id: "stop-to-walk", from: "stop", event: "advance", to: "walk" },
    { id: "walk-to-flash", from: "walk", event: "advance", to: "flash" },
    {
      id: "flash-to-stop",
      from: "flash",
      event: "advance",
      to: "stop",
      actions: [{ op: "inc", path: "crossings" }],
    },
  ],
  behaviors: [
    { id: "pause", label: "暂停", event: "$pause" },
    { id: "resume", label: "继续", event: "$resume" },
    { id: "next", label: "下一阶段", event: "advance" },
    { id: "reset", label: "重置", event: "$reset" },
  ],
  timers: [{ id: "phase", event: "advance", after: v("duration") }],
  presentation: {
    scene: {
      type: "svg",
      attrs: { viewBox: "0 0 200 250" },
      children: [
        {
          type: "rect",
          attrs: { x: 55, y: 15, width: 90, height: 150, rx: 18, fill: "#1f2937" },
          on: { click: "advance" },
        },
        {
          type: "circle",
          attrs: { cx: 100, cy: 62, r: 24 },
          bindings: { fill: cond(inState("stop"), c("#ef4444"), c("#4a1d1d")) },
        },
        {
          type: "circle",
          attrs: { cx: 100, cy: 118, r: 24 },
          bindings: { fill: walkFill },
        },
        {
          type: "text",
          attrs: {
            x: 100,
            y: 205,
            "text-anchor": "middle",
            "font-size": 28,
            "font-weight": "600",
            fill: "#1c1914",
          },
          text: v("remainingSeconds"),
        },
        {
          type: "text",
          attrs: { x: 100, y: 232, "text-anchor": "middle", "font-size": 14, fill: "#6b655a" },
          text: v("phaseLabel"),
        },
      ],
    },
  },
}
