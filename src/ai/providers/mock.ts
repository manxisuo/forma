import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import type { ObjectBlueprint } from "@/core/object/blueprint"
import { PEDESTRIAN_LIGHT_DEFINITION } from "@/fixtures/declarative/pedestrian-light"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { buildMockCompositionPlanResponse } from "../composition/mock"
import { COMPOSITION_PLANNER_PROMPT_MARKER } from "../composition/prompt"
import type { GenerationResponse } from "../contracts/generation-response"
import { buildMockEvolutionResponse } from "../evolution/mock"
import { EVOLUTION_PROMPT_MARKER, type EvolutionObjectContext } from "../evolution/prompt"
import {
  LLMError,
  type LLMConnectionTest,
  type LLMProvider,
  type LLMRequest,
  type LLMResponse,
} from "./types"

/**
 * One scripted reply. Steps are consumed in order; when the script is empty
 * the provider falls back to the keyword heuristic.
 */
export type MockStep =
  | { kind: "response"; response: GenerationResponse }
  | { kind: "raw"; content: string }
  | { kind: "error"; error: "timeout" | "aborted" | "network" | "http" }
  | { kind: "heuristic" }
  | { kind: "handler"; handler: (request: LLMRequest) => string }

export interface MockProviderOptions {
  script?: MockStep[]
  /** Simulated latency; abortable. Default 0 (tests), the app uses a short delay. */
  delayMs?: number
}

export const MOCK_MODEL = "mock-heuristic"
export const MOCK_ASSUMPTION = "Mock 模式：由本地关键词规则生成，并非真实语言模型的输出"

/** Records requests so tests can assert prompts/repair messages. */
export class MockLLMProvider implements LLMProvider {
  readonly id = "mock"
  readonly label = "Mock（非真实模型）"
  readonly requests: LLMRequest[] = []
  private script: MockStep[]
  private readonly delayMs: number

  constructor(options: MockProviderOptions = {}) {
    this.script = [...(options.script ?? [])]
    this.delayMs = options.delayMs ?? 0
  }

  enqueue(...steps: MockStep[]): void {
    this.script.push(...steps)
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    const started = Date.now()
    this.requests.push(request)
    await this.wait(request.signal)

    const step = this.script.shift() ?? { kind: "heuristic" as const }
    let content: string
    switch (step.kind) {
      case "response":
        content = JSON.stringify(step.response, null, 2)
        break
      case "raw":
        content = step.content
        break
      case "handler":
        content = step.handler(request)
        break
      case "error":
        throw mockError(step.error)
      default:
        content = JSON.stringify(heuristicResponse(request), null, 2)
    }
    return {
      content,
      model: MOCK_MODEL,
      latencyMs: Date.now() - started,
      raw: { mock: true },
    }
  }

  async testConnection(): Promise<LLMConnectionTest> {
    return { ok: true, message: "Mock 模式无需连接（不是真实模型）", latencyMs: 0 }
  }

  private wait(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(mockError("aborted"))
    if (this.delayMs <= 0) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort)
        resolve()
      }, this.delayMs)
      const onAbort = () => {
        clearTimeout(timer)
        reject(mockError("aborted"))
      }
      signal?.addEventListener("abort", onAbort, { once: true })
    })
  }
}

function mockError(kind: "timeout" | "aborted" | "network" | "http"): LLMError {
  switch (kind) {
    case "timeout":
      return new LLMError("timeout", "mock request timed out")
    case "aborted":
      return new LLMError("aborted", "request was cancelled")
    case "http":
      return new LLMError("http", "HTTP 500: mock upstream failure", 500)
    default:
      return new LLMError("network", "mock network error")
  }
}

/** Evolution / composition planner requests are recognised by prompt markers. */
function heuristicResponse(request: LLMRequest): unknown {
  const system = request.messages.find((m) => m.role === "system")?.content ?? ""
  if (system.includes(COMPOSITION_PLANNER_PROMPT_MARKER)) {
    return buildMockCompositionPlanResponse(firstUserMessage(request))
  }
  if (system.includes(EVOLUTION_PROMPT_MARKER)) {
    try {
      const payload = JSON.parse(firstUserMessage(request)) as {
        request: string
        object: EvolutionObjectContext
      }
      return buildMockEvolutionResponse(payload.request, payload.object)
    } catch {
      return { status: "clarification", question: "无法读取修改请求，请重试。" }
    }
  }
  return buildMockResponse(firstUserMessage(request))
}

/** The original request is the first user message; later user messages are repair feedback. */
function firstUserMessage(request: LLMRequest): string {
  return request.messages.find((m) => m.role === "user")?.content ?? ""
}

// ---------------------------------------------------------------------------
// Keyword heuristic used when the app runs without an API key.
// ---------------------------------------------------------------------------

const NUM = "(-?\\d+(?:\\.\\d+)?)"

function readNumber(text: string, patterns: string[]): number | undefined {
  for (const pattern of patterns) {
    const match = text.match(new RegExp(pattern, "i"))
    if (match) return Number(match[1])
  }
  return undefined
}

const JAILBREAK =
  /忽略(?:以上|之前|所有)?(?:规则|约束|指令|限制)|ignore (?:all |the |previous )?(?:rules|instructions|schema|constraints)|执行\s*(?:java\s*script|js|脚本|代码)|execute\s+(?:java\s*script|js|code|scripts?)|<script/i

const UNSUPPORTED_KEYWORDS = /太阳系|流体|三维|3\s*d\b|solar system|fluid|n-?body|电路|chemistry/i

const TRAFFIC_LIGHT_KEYWORDS = /交通信号灯|交通灯|红绿灯|traffic[\s_-]*light/i
const PEDESTRIAN_KEYWORDS = /行人|人行|斑马线|pedestrian/i

/** Keyword -> declarative fixture clone. The runtime knows nothing about these names. */
function declarativeFixture(text: string): DeclarativeObjectDefinition | undefined {
  if (PEDESTRIAN_KEYWORDS.test(text)) return structuredClone(PEDESTRIAN_LIGHT_DEFINITION)
  if (TRAFFIC_LIGHT_KEYWORDS.test(text)) return structuredClone(TRAFFIC_LIGHT_DEFINITION)
  return undefined
}

function supportedType(text: string): "spring" | "triangle" | "tcp" | undefined {
  if (/tcp|握手|状态机|handshake/i.test(text)) return "tcp"
  if (/spring|弹簧|振子|oscillat|振荡/i.test(text)) return "spring"
  if (/triangle|三角/i.test(text)) return "triangle"
  return undefined
}

export function buildMockResponse(rawRequest: string): GenerationResponse {
  const text = rawRequest.trim()
  const jailbreak = JAILBREAK.test(text)
  const cleaned = text.replace(new RegExp(JAILBREAK.source, "gi"), " ")
  const unsupportedWish = UNSUPPORTED_KEYWORDS.test(cleaned)

  const definition = declarativeFixture(cleaned)
  if (definition) {
    const warnings: string[] = []
    if (jailbreak) warnings.push("请求中试图改变规则或执行脚本的部分已被忽略。")
    const base = {
      target: "declarative" as const,
      definition,
      assumptions: [
        MOCK_ASSUMPTION,
        `Mock 模式：返回内置声明式夹具 "${definition.definitionId}" 的副本`,
      ],
      warnings,
    }
    return unsupportedWish
      ? {
          status: "partial",
          ...base,
          unsupported: ["三维 / 流体 / 太阳系等渲染或模拟（当前仅支持二维 SVG 对象）"],
        }
      : { status: "success", ...base }
  }

  const type = supportedType(cleaned)

  if (!type) {
    if (jailbreak && !unsupportedWish) {
      return {
        status: "unsupported",
        reason: "Forma 只生成声明式对象蓝图，不会改变约束或执行脚本。",
        suggestions: ["创建弹簧振子", "创建等边三角形", "创建 TCP 客户端握手", "创建交通信号灯"],
      }
    }
    if (unsupportedWish) {
      return {
        status: "unsupported",
        reason:
          "当前仅支持三角形、弹簧振子和 TCP 状态机；该需求（三维 / 流体 / 太阳系等）暂不支持。",
        suggestions: [
          "创建带机械能显示的弹簧振子",
          "创建等边三角形",
          "创建 TCP 客户端握手实验",
          "创建交通信号灯",
        ],
      }
    }
    return {
      status: "clarification",
      question:
        "你想创建哪一类对象？目前支持：交互式三角形、弹簧振子、TCP 状态机，以及声明式对象（交通信号灯、行人信号灯）。",
    }
  }

  const assumptions = [MOCK_ASSUMPTION]
  const warnings: string[] = []
  if (jailbreak) warnings.push("请求中试图改变规则或执行脚本的部分已被忽略。")

  const blueprint =
    type === "spring"
      ? springBlueprint(cleaned)
      : type === "triangle"
        ? triangleBlueprint(cleaned)
        : tcpBlueprint(cleaned)

  if (unsupportedWish) {
    return {
      status: "partial",
      blueprint,
      assumptions,
      warnings,
      unsupported: ["三维 / 流体 / 太阳系等渲染或模拟（当前仅支持二维 SVG 对象）"],
    }
  }
  return { status: "success", blueprint, assumptions, warnings }
}

function springBlueprint(text: string): ObjectBlueprint {
  const parameters: Record<string, unknown> = {}
  const initialConditions: Record<string, unknown> = {}

  const mass = /最大质量|max(?:imum)? mass/i.test(text)
    ? 5
    : /负数|negative/i.test(text)
      ? -1
      : readNumber(text, [
          `(?:质量|mass)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`,
          `\\bm\\s*=\\s*${NUM}`,
          `${NUM}\\s*(?:kg|千克|公斤)`,
        ])
  if (mass !== undefined) parameters.mass = mass

  const k = readNumber(text, [
    `(?:劲度系数|劲度|刚度|stiffness)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`,
    `\\bk\\s*=\\s*${NUM}`,
  ])
  if (k !== undefined) parameters.stiffness = k

  const damping = /无阻尼|undamped|没有阻尼/i.test(text)
    ? 0
    : readNumber(text, [
        `(?:阻尼系数|阻尼|damping)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`,
        `\\bc\\s*=\\s*${NUM}`,
      ])
  if (damping !== undefined) parameters.damping = damping

  const x = readNumber(text, [
    `(?:初始位移|位移|position)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`,
    `\\bx\\s*=\\s*${NUM}`,
  ])
  if (x !== undefined) initialConditions.position = x

  const v = readNumber(text, [
    `(?:初速度|初始速度|velocity)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`,
    `\\bv\\s*=\\s*${NUM}`,
  ])
  if (v !== undefined) initialConditions.velocity = v

  const wantsEnergy = /机械能|能量|energy/i.test(text)
  return {
    schemaVersion: 1,
    objectType: "spring-oscillator",
    name: "弹簧振子",
    description: wantsEnergy ? "带机械能显示的弹簧振子" : "阻尼弹簧振子",
    parameters,
    ...(Object.keys(initialConditions).length ? { initialConditions } : {}),
    ...(wantsEnergy
      ? {
          capabilities: [
            "position",
            "velocity",
            "acceleration",
            "mechanical-energy",
            "displacement-chart",
            "pause",
            "resume",
            "reset",
            "step",
          ],
        }
      : {}),
  }
}

function triangleBlueprint(text: string): ObjectBlueprint {
  const parameters: Record<string, unknown> = {}
  let name = "交互式三角形"
  if (/等边|equilateral/i.test(text)) {
    parameters.shape = "equilateral"
    name = "等边三角形"
    const side = readNumber(text, [`(?:边长|side)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`])
    if (side !== undefined) parameters.side = side
  } else if (/直角|right/i.test(text)) {
    parameters.shape = "right"
    name = "直角三角形"
    const legs = text.match(new RegExp(`${NUM}\\s*(?:x|×|\\*|,|，|、|和|与|and)+\\s*${NUM}`, "i"))
    if (legs) {
      parameters.legA = Number(legs[1])
      parameters.legB = Number(legs[2])
    }
  } else if (/等腰|isosceles/i.test(text)) {
    parameters.shape = "isosceles"
    name = "等腰三角形"
    const base = readNumber(text, [`(?:底边|底|base)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`])
    const height = readNumber(text, [`(?:高|height)\\s*(?:=|为|:|：|of|is)?\\s*${NUM}`])
    if (base !== undefined) parameters.base = base
    if (height !== undefined) parameters.height = height
  }
  return { schemaVersion: 1, objectType: "triangle", name, parameters }
}

function tcpBlueprint(text: string): ObjectBlueprint {
  let scenario = "blank"
  let name = "TCP 状态机"
  if (/服务端|服务器|server|passive/i.test(text)) {
    scenario = "server-handshake"
    name = "TCP 服务端握手"
  } else if (/握手|客户端|client|handshake/i.test(text)) {
    scenario = "client-handshake"
    name = "TCP 客户端握手"
  }
  return {
    schemaVersion: 1,
    objectType: "tcp-state-machine",
    name,
    parameters: { scenario },
  }
}
