import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { createProxyServer, resolveConfig, resolveUpstream, type ProxyConfig } from "./server"

const servers: Array<ReturnType<typeof createProxyServer>> = []

async function start(overrides: Partial<ProxyConfig> = {}) {
  const calls: Array<{
    url: string
    headers: Record<string, string>
    body: Record<string, unknown>
  }> = []
  const config = resolveConfig(
    { FORMA_LLM_BASE_URL: "https://llm.example.com/v1", FORMA_LLM_API_KEY: "env-key" },
    {
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          headers: (init as RequestInit).headers as Record<string, string>,
          body: JSON.parse((init as RequestInit).body as string),
        })
        return new Response(JSON.stringify({ choices: [] }), { status: 200 })
      },
      ...overrides,
    },
  )
  const server = createProxyServer(config)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { base, calls, config }
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))))
})

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })

describe("llm proxy", () => {
  it("answers POST /health without exposing the key", async () => {
    const { base } = await start()
    const res = await post(`${base}/health`, {})
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.serverKeyConfigured).toBe(true)
    expect(JSON.stringify(json)).not.toContain("env-key")
  })

  it("forwards chat completions with the env key and only whitelisted fields", async () => {
    const { base, calls } = await start()
    const res = await post(`${base}/v1/chat/completions`, {
      model: "m",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
      tools: [{ evil: true }],
    })
    expect(res.status).toBe(200)
    expect(calls[0].url).toBe("https://llm.example.com/v1/chat/completions")
    expect(calls[0].headers.Authorization).toBe("Bearer env-key")
    expect(calls[0].body.stream).toBe(false)
    expect(calls[0].body.tools).toBeUndefined()
  })

  it("prefers a browser-supplied key and allow-listed base URL", async () => {
    const { base, calls } = await start()
    await post(
      `${base}/v1/chat/completions`,
      { messages: [] },
      { "X-Forma-Api-Key": "byok", "X-Forma-Base-Url": "https://llm.example.com/v2" },
    )
    expect(calls[0].headers.Authorization).toBe("Bearer byok")
    expect(calls[0].url).toBe("https://llm.example.com/v2/chat/completions")
  })

  it("rejects hosts outside the allowlist (no arbitrary proxying)", async () => {
    const { base, calls } = await start()
    const res = await post(
      `${base}/v1/chat/completions`,
      { messages: [] },
      { "X-Forma-Base-Url": "https://evil.example.org/v1" },
    )
    expect(res.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it("requires a key, limits body size and rejects bad JSON", async () => {
    const noKey = await start({ apiKey: undefined })
    expect((await post(`${noKey.base}/v1/chat/completions`, { messages: [] })).status).toBe(401)

    const { base } = await start({ maxBodyBytes: 100 })
    const big = await post(`${base}/v1/chat/completions`, {
      messages: [{ content: "x".repeat(500) }],
    })
    expect(big.status).toBe(413)
    expect((await post(`${base}/v1/chat/completions`, "{nope")).status).toBe(400)
  })

  it("enforces CORS origins and 404s other paths", async () => {
    const { base } = await start()
    const bad = await post(`${base}/health`, {}, { Origin: "https://evil.example.org" })
    expect(bad.status).toBe(403)
    const good = await post(`${base}/health`, {}, { Origin: "http://localhost:5173" })
    expect(good.headers.get("access-control-allow-origin")).toBe("http://localhost:5173")
    expect((await post(`${base}/other`, {})).status).toBe(404)
  })
})

describe("resolveUpstream", () => {
  const config = resolveConfig({ FORMA_LLM_BASE_URL: "https://llm.example.com/v1" })

  it("defaults to configured upstream and validates overrides", () => {
    expect(resolveUpstream(config, undefined)).toBe("https://llm.example.com/v1")
    expect(() => resolveUpstream(config, "http://llm.example.com/v1")).toThrow()
    expect(() => resolveUpstream(config, "https://user:pw@llm.example.com/v1")).toThrow()
    expect(() => resolveUpstream(config, "not a url")).toThrow()
  })
})
