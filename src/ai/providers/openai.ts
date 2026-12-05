import { redactSecrets } from "../redact"
import {
  LLMError,
  type LLMConnectionTest,
  type LLMProvider,
  type LLMRequest,
  type LLMResponse,
  type LLMUsage,
} from "./types"

export type OpenAIConnectionMode = "proxy" | "direct"

export const DEFAULT_PROXY_URL = "http://127.0.0.1:8787"
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
export const DEFAULT_TIMEOUT_MS = 60_000

export interface OpenAICompatibleConfig {
  /** Upstream OpenAI-compatible base URL, e.g. https://api.openai.com/v1 */
  baseUrl: string
  model: string
  /** Kept in memory by the caller; never logged. In proxy mode it may be empty (proxy env key). */
  apiKey?: string
  /** `proxy` = browser -> local proxy (preferred); `direct` = browser -> API (experimental, CORS/key exposure). */
  mode: OpenAIConnectionMode
  proxyUrl?: string
  timeoutMs?: number
  fetch?: typeof fetch
}

interface TimeoutScope {
  signal: AbortSignal
  timedOut: () => boolean
  dispose: () => void
}

function createScope(external: AbortSignal | undefined, timeoutMs: number): TimeoutScope {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onAbort = () => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener("abort", onAbort, { once: true })
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      external?.removeEventListener("abort", onAbort)
    },
  }
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "")
}

function mapUsage(usage: unknown): LLMUsage | undefined {
  if (!usage || typeof usage !== "object") return undefined
  const u = usage as Record<string, unknown>
  const num = (value: unknown) => (typeof value === "number" ? value : undefined)
  return {
    promptTokens: num(u.prompt_tokens),
    completionTokens: num(u.completion_tokens),
    totalTokens: num(u.total_tokens),
  }
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly id = "openai-compatible"
  readonly label: string
  private readonly config: OpenAICompatibleConfig

  constructor(config: OpenAICompatibleConfig) {
    this.config = config
    this.label = `OpenAI-compatible (${config.mode})`
  }

  /** Endpoint the browser talks to. */
  get endpoint(): string {
    return this.config.mode === "proxy"
      ? `${trimSlash(this.config.proxyUrl || DEFAULT_PROXY_URL)}/v1/chat/completions`
      : `${trimSlash(this.config.baseUrl)}/chat/completions`
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    const key = this.config.apiKey?.trim()
    if (this.config.mode === "proxy") {
      // Tell the proxy which allow-listed upstream to use; key is optional (env key on the proxy).
      headers["X-Forma-Base-Url"] = trimSlash(this.config.baseUrl)
      if (key) headers["X-Forma-Api-Key"] = key
    } else if (key) {
      headers.Authorization = `Bearer ${key}`
    }
    return headers
  }

  private async post(
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
    timeoutMs: number,
  ): Promise<{ status: number; text: string; ok: boolean }> {
    const doFetch = this.config.fetch ?? globalThis.fetch.bind(globalThis)
    const scope = createScope(signal, timeoutMs)
    try {
      const response = await doFetch(this.endpoint, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: scope.signal,
      })
      const text = await response.text()
      return { status: response.status, text, ok: response.ok }
    } catch (error) {
      if (scope.timedOut()) throw new LLMError("timeout", `request timed out after ${timeoutMs} ms`)
      if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
        throw new LLMError("aborted", "request was cancelled")
      }
      const hint =
        this.config.mode === "direct"
          ? " (direct mode needs the API to allow browser CORS; prefer proxy mode)"
          : " (is the local proxy running? pnpm proxy)"
      throw new LLMError(
        "network",
        `network error: ${redactSecrets(error instanceof Error ? error.message : String(error))}${hint}`,
      )
    } finally {
      scope.dispose()
    }
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    const started = Date.now()
    const timeoutMs = request.timeoutMs ?? this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const model = request.model || this.config.model
    const body: Record<string, unknown> = {
      model,
      messages: request.messages,
      temperature: request.temperature ?? 0.2,
    }
    const wantsJson = request.responseFormat === "json"
    if (wantsJson) body.response_format = { type: "json_object" }

    let result = await this.post(body, request.signal, timeoutMs)
    if (!result.ok && wantsJson && (result.status === 400 || result.status === 422)) {
      // Some OpenAI-compatible servers reject response_format; retry once without it.
      delete body.response_format
      result = await this.post(body, request.signal, timeoutMs)
    }
    if (!result.ok) {
      throw new LLMError(
        "http",
        `HTTP ${result.status}: ${redactSecrets(result.text).slice(0, 300) || "empty body"}`,
        result.status,
      )
    }

    let payload: unknown
    try {
      payload = JSON.parse(result.text)
    } catch {
      throw new LLMError("invalid_response", "provider returned a non-JSON body")
    }
    const data = payload as {
      model?: unknown
      choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }>
      usage?: unknown
      id?: unknown
    }
    const content = data.choices?.[0]?.message?.content
    if (typeof content !== "string") {
      throw new LLMError("invalid_response", "provider response has no choices[0].message.content")
    }
    return {
      content,
      model: typeof data.model === "string" ? data.model : model,
      usage: mapUsage(data.usage),
      latencyMs: Date.now() - started,
      raw: {
        id: data.id,
        model: data.model,
        finishReason: data.choices?.[0]?.finish_reason,
        usage: data.usage,
      },
    }
  }

  async testConnection(signal?: AbortSignal): Promise<LLMConnectionTest> {
    const started = Date.now()
    try {
      const response = await this.generate({
        messages: [{ role: "user", content: 'Reply with the single word "ok".' }],
        temperature: 0,
        timeoutMs: Math.min(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS, 20_000),
        signal,
      })
      return {
        ok: true,
        message: `连接成功 (${response.model})`,
        latencyMs: Date.now() - started,
      }
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? redactSecrets(error.message) : "unknown error",
        latencyMs: Date.now() - started,
      }
    }
  }
}
