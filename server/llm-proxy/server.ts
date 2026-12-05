import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"

export interface ProxyConfig {
  port: number
  /** Upstream used when the browser does not name one. Must be OpenAI-compatible. */
  upstreamBaseUrl: string
  /** Hosts the proxy may forward to. Defaults to the host of `upstreamBaseUrl`. */
  allowedHosts: string[]
  /** Optional server-side key (FORMA_LLM_API_KEY). Never echoed back. */
  apiKey?: string
  /** Browser origins allowed to call the proxy (local Vite dev/preview). */
  allowedOrigins: string[]
  maxBodyBytes: number
  timeoutMs: number
  fetchImpl?: typeof fetch
}

export const DEFAULT_ORIGINS = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
]

const FORWARDED_FIELDS = [
  "model",
  "messages",
  "temperature",
  "top_p",
  "max_tokens",
  "response_format",
] as const

export function resolveConfig(
  env: Record<string, string | undefined>,
  overrides: Partial<ProxyConfig> = {},
): ProxyConfig {
  const upstreamBaseUrl = (env.FORMA_LLM_BASE_URL || "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  )
  const allowedHosts = (env.FORMA_LLM_ALLOWED_HOSTS || new URL(upstreamBaseUrl).host)
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
  const origins = env.FORMA_PROXY_ORIGINS
    ? env.FORMA_PROXY_ORIGINS.split(",").map((o) => o.trim())
    : DEFAULT_ORIGINS
  return {
    port: Number(env.FORMA_PROXY_PORT) || 8787,
    upstreamBaseUrl,
    allowedHosts,
    apiKey: env.FORMA_LLM_API_KEY || undefined,
    allowedOrigins: origins,
    maxBodyBytes: 1_000_000,
    timeoutMs: Number(env.FORMA_PROXY_TIMEOUT_MS) || 60_000,
    ...overrides,
  }
}

// No TS parameter properties: Node runs this file with type stripping only.
class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
}

/** Validate a caller-supplied upstream base URL against the allowlist. */
export function resolveUpstream(config: ProxyConfig, requested: string | undefined): string {
  if (!requested) return config.upstreamBaseUrl
  let url: URL
  try {
    url = new URL(requested)
  } catch {
    throw new HttpError(400, "X-Forma-Base-Url is not a valid URL")
  }
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname))
  if (!secure) throw new HttpError(403, "upstream must use https")
  if (url.username || url.password) throw new HttpError(403, "credentials in URL are not allowed")
  if (!config.allowedHosts.includes(url.host.toLowerCase())) {
    throw new HttpError(
      403,
      `upstream host "${url.host}" is not allowed; set FORMA_LLM_ALLOWED_HOSTS to permit it`,
    )
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "")
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let exceeded = false
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (exceeded) return
      if (size > limit) {
        // Stop buffering; the response is sent now and the socket closed afterwards.
        exceeded = true
        chunks.length = 0
        reject(new HttpError(413, "request body too large"))
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    req.on("error", reject)
  })
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const text = typeof body === "string" ? body : JSON.stringify(body)
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers })
  res.end(text)
}

export function createProxyServer(config: ProxyConfig): Server {
  const doFetch = config.fetchImpl ?? fetch

  return createServer(async (req, res) => {
    const origin = req.headers.origin
    const originAllowed = !origin || config.allowedOrigins.includes(origin)
    const cors: Record<string, string> =
      origin && originAllowed
        ? {
            "Access-Control-Allow-Origin": origin,
            Vary: "Origin",
            "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Forma-Api-Key, X-Forma-Base-Url",
            "Access-Control-Max-Age": "600",
          }
        : {}

    try {
      if (!originAllowed) throw new HttpError(403, "origin not allowed")
      const path = (req.url ?? "").split("?")[0]

      if (req.method === "OPTIONS") {
        res.writeHead(204, cors)
        res.end()
        return
      }

      if (path === "/health" && (req.method === "POST" || req.method === "GET")) {
        send(
          res,
          200,
          {
            ok: true,
            upstream: new URL(config.upstreamBaseUrl).host,
            allowedHosts: config.allowedHosts,
            serverKeyConfigured: Boolean(config.apiKey),
          },
          cors,
        )
        return
      }

      if (path === "/v1/chat/completions" && req.method === "POST") {
        const upstreamBase = resolveUpstream(config, headerValue(req, "x-forma-base-url"))
        const apiKey = headerValue(req, "x-forma-api-key")?.trim() || config.apiKey
        if (!apiKey) {
          throw new HttpError(
            401,
            "no API key: set FORMA_LLM_API_KEY on the proxy or enter a key in Forma settings",
          )
        }

        let parsed: unknown
        try {
          parsed = JSON.parse(await readBody(req, config.maxBodyBytes))
        } catch (error) {
          if (error instanceof HttpError) throw error
          throw new HttpError(400, "body must be valid JSON")
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new HttpError(400, "body must be a JSON object")
        }
        const source = parsed as Record<string, unknown>
        const body: Record<string, unknown> = { stream: false }
        for (const field of FORWARDED_FIELDS) {
          if (source[field] !== undefined) body[field] = source[field]
        }
        if (!Array.isArray(body.messages)) throw new HttpError(400, "messages must be an array")

        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), config.timeoutMs)
        let upstream: Response
        try {
          upstream = await doFetch(`${upstreamBase}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(body),
            signal: controller.signal,
            redirect: "error",
          })
        } catch {
          if (controller.signal.aborted) throw new HttpError(504, "upstream timed out")
          // Deliberately generic: error text could echo request details.
          throw new HttpError(502, "could not reach upstream")
        } finally {
          clearTimeout(timer)
        }
        const text = await upstream.text()
        send(res, upstream.status, text, cors)
        return
      }

      throw new HttpError(404, "not found")
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      const message = error instanceof HttpError ? error.message : "internal error"
      if (!res.headersSent) {
        send(
          res,
          status,
          { error: { message } },
          status === 413 ? { ...cors, Connection: "close" } : cors,
        )
        if (status === 413) res.on("finish", () => req.destroy())
      } else res.end()
    }
  })
}

function headerValue(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}
