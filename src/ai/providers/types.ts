export interface LLMMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface LLMRequest {
  messages: LLMMessage[]
  model?: string
  temperature?: number
  responseFormat?: "json" | "text"
  signal?: AbortSignal
  timeoutMs?: number
}

export interface LLMUsage {
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
}

export interface LLMResponse {
  content: string
  model: string
  usage?: LLMUsage
  latencyMs: number
  /** Provider payload for debugging. Must never contain secrets. */
  raw?: unknown
}

export interface LLMConnectionTest {
  ok: boolean
  message: string
  latencyMs: number
}

export interface LLMProvider {
  id: string
  label: string
  generate(request: LLMRequest): Promise<LLMResponse>
  testConnection?(signal?: AbortSignal): Promise<LLMConnectionTest>
}

export type LLMErrorKind = "aborted" | "timeout" | "network" | "http" | "invalid_response"

/** Provider failure. Messages are safe to display (no secrets). */
export class LLMError extends Error {
  readonly kind: LLMErrorKind
  readonly status?: number

  constructor(kind: LLMErrorKind, message: string, status?: number) {
    super(message)
    this.name = "LLMError"
    this.kind = kind
    this.status = status
  }
}
