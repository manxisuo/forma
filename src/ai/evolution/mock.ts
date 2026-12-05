import type { Expr, SvgNode } from "@/core/declarative/types"
import type { EvolutionOp } from "@/core/evolution/types"
import type { EvolutionResponse } from "./contract"
import type { DeclarativeEvolutionContext, EvolutionObjectContext } from "./prompt"

/**
 * Keyword heuristic used by the Mock provider for evolution requests. It is scripted against
 * the *shape* of the object it is shown (parameter labels, lamp bindings), not against any
 * runtime special case: the output is an ordinary patch that goes through the same validation
 * as a real model's answer. NOT a language model.
 */
export const MOCK_EVOLUTION_ASSUMPTION =
  "Mock 模式：由本地关键词规则生成修改，并非真实语言模型的输出"

const NUM = "(-?\\d+(?:\\.\\d+)?)"

const COLOR_WORDS: Array<{ re: RegExp; word: string; zh: string }> = [
  { re: /绿灯|green/i, word: "green", zh: "绿灯" },
  { re: /红灯|red/i, word: "red", zh: "红灯" },
  { re: /黄灯|yellow/i, word: "yellow", zh: "黄灯" },
]

const c = (value: number | string | boolean): Expr => ({ op: "const", value })
const v = (name: string): Expr => ({ op: "var", name })

const CHANGE_VERB = /改|设|调|为|成|=|:|：|\bto\b|\bis\b/i

/** Number following `token` within a short gap; `strict` additionally needs a "change to" verb in the gap. */
function numberAfter(text: string, token: string, strict = false): number | undefined {
  const index = text.toLowerCase().indexOf(token.toLowerCase())
  if (index < 0) return undefined
  const rest = text.slice(index + token.length)
  const match = rest.match(new RegExp(`^([^\\d\\n-]{0,14}?)${NUM}`))
  if (!match) return undefined
  if (strict && !CHANGE_VERB.test(match[1])) return undefined
  return Number(match[2])
}

function parameterTokens(key: string, label: string | undefined): string[] {
  const tokens = [key]
  if (label) {
    tokens.push(label)
    const stem = label.replace(/(持续时间|时长|时间|duration)$/i, "")
    if (stem && stem !== label) tokens.push(stem)
  }
  const first = key.match(/^[a-z]+/)?.[0]
  if (first && first.length >= 3) tokens.push(first)
  return tokens.filter((token) => token.length >= 2)
}

function parameterOps(request: string, ctx: DeclarativeEvolutionContext): EvolutionOp[] {
  const ops: EvolutionOp[] = []
  for (const param of ctx.definition.parameters) {
    if (param.type !== "number") continue
    for (const token of parameterTokens(param.key, param.label)) {
      const value = numberAfter(request, token, token !== param.key)
      if (value !== undefined) {
        ops.push({ op: "set-parameter", key: param.key, value })
        break
      }
    }
  }
  return ops
}

function collectNodes(
  node: SvgNode,
  path: number[] = [],
): Array<{ path: number[]; node: SvgNode }> {
  return [
    { path, node },
    ...(node.children ?? []).flatMap((child, index) => collectNodes(child, [...path, index])),
  ]
}

function mentionsConst(expr: Expr | undefined, value: string): boolean {
  if (!expr) return false
  if (expr.op === "const") return expr.value === value
  return Object.values(expr).some((child) =>
    Array.isArray(child)
      ? child.some((item) => typeof item === "object" && item && mentionsConst(item as Expr, value))
      : typeof child === "object" && child !== null && mentionsConst(child as Expr, value),
  )
}

function mentionsVar(expr: Expr | undefined, name: string): boolean {
  if (!expr) return false
  if (expr.op === "var") return expr.name === name
  return Object.values(expr).some((child) =>
    Array.isArray(child)
      ? child.some((item) => typeof item === "object" && item && mentionsVar(item as Expr, name))
      : typeof child === "object" && child !== null && mentionsVar(child as Expr, name),
  )
}

/** blink: a computed square wave + the lamp's fill binding wrapped so it turns off on the "off" half. */
function blinkOps(
  request: string,
  ctx: DeclarativeEvolutionContext,
): { ops: EvolutionOp[]; plan: string[]; summary: string } | { unsupported: string } {
  const def = ctx.definition
  const color = COLOR_WORDS.find((item) => item.re.test(request)) ?? COLOR_WORDS[0]
  const state = def.states.find(
    (s) => s.id.toLowerCase() === color.word || s.label.includes(color.zh),
  )
  if (!state) return { unsupported: `对象里没有「${color.zh}」对应的状态，无法让它闪烁。` }

  const lamp = collectNodes(def.presentation.scene).find(({ node }) => {
    const fill = node.bindings?.fill
    return fill?.op === "if" && mentionsConst(fill.cond, state.id)
  })
  if (!lamp) return { unsupported: `场景中没有绑定到「${state.label}」状态的灯，无法添加闪烁。` }
  const fill = lamp.node.bindings?.fill
  if (!fill || fill.op !== "if")
    return { unsupported: "灯的填充绑定不是条件表达式，无法安全改写。" }
  if (mentionsVar(fill, "blinkOn")) return { unsupported: `「${state.label}」已经带有闪烁效果。` }

  const ops: EvolutionOp[] = []
  if (!def.computed.some((item) => item.key === "blinkOn")) {
    ops.push({
      op: "add-computed",
      computed: {
        key: "blinkOn",
        type: "boolean",
        label: "闪烁相位",
        expr: {
          op: "lt",
          left: { op: "mod", args: [v("elapsedInState"), c(1)] },
          right: c(0.5),
        },
      },
    })
  }
  const lastSeconds = def.computed.some((item) => item.key === "remainingTime")
  const off: Expr = { op: "not", arg: v("blinkOn") }
  const offPhase: Expr = lastSeconds
    ? { op: "and", args: [{ op: "lte", left: v("remainingTime"), right: c(3) }, off] }
    : off
  ops.push({
    op: "update-scene-node",
    path: lamp.path,
    patch: {
      bindings: {
        fill: {
          op: "if",
          cond: fill.cond,
          then: { op: "if", cond: offPhase, then: fill.else, else: fill.then },
          else: fill.else,
        },
      },
    },
  })
  return {
    ops,
    plan: [
      "新增计算量 blinkOn（每秒一次的方波）",
      `改写${state.label}灯的 fill 绑定：${lastSeconds ? "最后 3 秒内" : "整个阶段"}按 blinkOn 闪烁`,
    ],
    summary: `${state.label}${lastSeconds ? "最后 3 秒" : ""}闪烁`,
  }
}

function declarativeResponse(request: string, ctx: DeclarativeEvolutionContext): EvolutionResponse {
  const ops: EvolutionOp[] = []
  const plan: string[] = []
  const summaries: string[] = []

  const params = parameterOps(request, ctx)
  for (const op of params) {
    if (op.op !== "set-parameter") continue
    const label = ctx.definition.parameters.find((p) => p.key === op.key)?.label ?? op.key
    ops.push(op)
    plan.push(`将 ${label}（${op.key}）设为 ${String(op.value)}`)
    summaries.push(`${label}改为 ${String(op.value)}`)
  }

  if (/闪烁|闪动|blink|flash/i.test(request)) {
    const blink = blinkOps(request, ctx)
    if ("unsupported" in blink) {
      return {
        status: "unsupported",
        reason: blink.unsupported,
        suggestions: ["修改某个参数的数值"],
      }
    }
    ops.push(...blink.ops)
    plan.push(...blink.plan)
    summaries.push(blink.summary)
  }

  if (!ops.length) {
    return {
      status: "clarification",
      question:
        "想怎么修改这个对象？例如「把绿灯时长改成 30 秒」或「让绿灯最后几秒闪烁」（Mock 只认这类关键词）。",
    }
  }
  return {
    status: "success",
    understanding: `按请求修改「${ctx.name}」：${summaries.join("；")}`,
    plan,
    patch: { summary: summaries.join("；"), ops },
    assumptions: [MOCK_EVOLUTION_ASSUMPTION],
    warnings: [],
    unsupported: [],
  }
}

function readSpringNumber(request: string, tokens: string[]): number | undefined {
  for (const token of tokens) {
    const value = numberAfter(request, token)
    if (value !== undefined) return value
  }
  return undefined
}

export function buildMockEvolutionResponse(
  request: string,
  object: EvolutionObjectContext,
): EvolutionResponse {
  const text = request.trim()
  if (object.kind === "declarative") return declarativeResponse(text, object)

  if (object.objectType === "tcp-state-machine") {
    return {
      status: "unsupported",
      reason: "TCP 状态机没有可修改的属性：状态、转移等结构性修改暂不支持。",
      suggestions: ["改为创建一个新的声明式状态机对象"],
    }
  }

  const ops: EvolutionOp[] = []
  const summaries: string[] = []
  if (object.objectType === "spring-oscillator") {
    const entries: Array<[string, string[], string]> = [
      ["mass", ["质量", "mass"], "质量"],
      ["k", ["劲度系数", "劲度", "刚度", "stiffness"], "劲度系数"],
      ["damping", ["阻尼系数", "阻尼", "damping"], "阻尼"],
    ]
    for (const [key, tokens, label] of entries) {
      const value = readSpringNumber(text, tokens)
      if (value !== undefined) {
        ops.push({ op: "set-property", key, value })
        summaries.push(`${label}改为 ${value}`)
      }
    }
  } else if (object.objectType === "triangle" && /辅助|标注|helper/i.test(text)) {
    const off = /隐藏|关闭|不显示|取消|hide|off/i.test(text)
    ops.push({ op: "set-property", key: "showHelpers", value: !off })
    summaries.push(off ? "隐藏辅助标注" : "显示辅助标注")
  }

  if (!ops.length) {
    return {
      status: "unsupported",
      reason: `当前只支持修改 ${object.evolvableProperties.join(" / ") || "（无）"}；该请求超出内置对象的可修改范围。`,
      suggestions: object.evolvableProperties.map((key) => `修改 ${key}`),
    }
  }
  return {
    status: "success",
    understanding: `按请求修改「${object.name}」：${summaries.join("；")}`,
    plan: summaries,
    patch: { summary: summaries.join("；"), ops },
    assumptions: [MOCK_EVOLUTION_ASSUMPTION],
    warnings: [],
    unsupported: [],
  }
}
