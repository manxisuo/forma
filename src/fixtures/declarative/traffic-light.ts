import type { DeclarativeObjectDefinition, Expr, Value } from "@/core/declarative/types"

/**
 * Hand-authored traffic light, used to prove the declarative runtime. There is no
 * TrafficLight domain model anywhere: states, timing, behaviors and the SVG are all data
 * interpreted by the shared runtime and the shared scene renderer.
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
/** Pick one of three values by traffic-light state. */
const byState = (red: Value, green: Value, yellow: Value): Expr =>
  cond(inState("red"), c(red), cond(inState("green"), c(green), c(yellow)))
const lampFill = (id: string, on: string, off: string): Expr => cond(inState(id), c(on), c(off))

export const TRAFFIC_LIGHT_DEFINITION: DeclarativeObjectDefinition = {
  schemaVersion: 1,
  definitionId: "traffic-light",
  metadata: {
    name: "交通信号灯",
    description: "红 → 绿 → 黄循环的交通信号灯，各阶段时长可调。",
    category: "state-machine",
  },
  parameters: [
    {
      key: "redDuration",
      type: "number",
      label: "红灯时长",
      default: 25,
      min: 5,
      max: 60,
      unit: "s",
      writable: true,
    },
    {
      key: "greenDuration",
      type: "number",
      label: "绿灯时长",
      default: 20,
      min: 5,
      max: 60,
      unit: "s",
      writable: true,
    },
    {
      key: "yellowDuration",
      type: "number",
      label: "黄灯时长",
      default: 3,
      min: 1,
      max: 10,
      unit: "s",
      writable: true,
    },
  ],
  variables: [{ key: "cycles", type: "number", label: "完成周期数" }],
  states: [
    { id: "red", label: "红灯" },
    { id: "green", label: "绿灯" },
    { id: "yellow", label: "黄灯" },
  ],
  initial: { state: "red", variables: { cycles: 0 }, running: true },
  computed: [
    {
      key: "duration",
      type: "number",
      label: "当前阶段时长",
      expr: cond(
        inState("red"),
        v("redDuration"),
        cond(inState("green"), v("greenDuration"), v("yellowDuration")),
      ),
    },
    {
      key: "remainingTime",
      type: "number",
      label: "剩余时间",
      expr: {
        op: "call",
        name: "max",
        args: [c(0), { op: "sub", args: [v("duration"), v("elapsedInState")] }],
      },
    },
    {
      key: "remainingSeconds",
      type: "number",
      label: "倒计时",
      expr: { op: "call", name: "ceil", args: [v("remainingTime")] },
    },
    {
      key: "phaseLabel",
      type: "string",
      label: "阶段",
      expr: byState("红灯", "绿灯", "黄灯"),
    },
  ],
  events: [{ id: "advance", label: "进入下一阶段" }],
  transitions: [
    { id: "red-to-green", from: "red", event: "advance", to: "green" },
    { id: "green-to-yellow", from: "green", event: "advance", to: "yellow" },
    {
      id: "yellow-to-red",
      from: "yellow",
      event: "advance",
      to: "red",
      actions: [{ op: "inc", path: "cycles" }],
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
      attrs: { viewBox: "0 0 200 290" },
      children: [
        {
          type: "rect",
          attrs: { x: 55, y: 15, width: 90, height: 200, rx: 18, fill: "#1f2937" },
          on: { click: "advance" },
        },
        {
          type: "circle",
          attrs: { cx: 100, cy: 62, r: 22 },
          bindings: { fill: lampFill("red", "#ef4444", "#4a1d1d") },
        },
        {
          type: "circle",
          attrs: { cx: 100, cy: 115, r: 22 },
          bindings: { fill: lampFill("yellow", "#facc15", "#4a3d0f") },
        },
        {
          type: "circle",
          attrs: { cx: 100, cy: 168, r: 22 },
          bindings: { fill: lampFill("green", "#22c55e", "#10361d") },
        },
        {
          type: "text",
          attrs: {
            x: 100,
            y: 252,
            "text-anchor": "middle",
            "font-size": 28,
            "font-weight": "600",
            fill: "#1c1914",
          },
          text: v("remainingSeconds"),
        },
        {
          type: "text",
          attrs: { x: 100, y: 276, "text-anchor": "middle", "font-size": 14, fill: "#6b655a" },
          text: v("phaseLabel"),
        },
      ],
    },
  },
}
