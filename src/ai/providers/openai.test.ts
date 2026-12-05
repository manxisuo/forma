import { describe, expect, it } from "vitest"
import { OpenAICompatibleProvider } from "./openai"
import { LLMError } from "./types"

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
}

const ok = {
  id: "x",
  model: "m1",
  choices: [{ message: { content: '{"status":"clarification","question":"?"}' } }],
  usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
}

describe("OpenAICompatibleProvider", () => {
  it("direct mode: sends bearer auth to base URL and maps the response", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1/",
      model: "m1",
      apiKey: "sk-secret",
      mode: "direct",
      fetch: async (url, init) => {
        calls.push({ url: String(url), init: init as RequestInit })
        return jsonResponse(200, ok)
      },
    })
    const res = await provider.generate({
      messages: [{ role: "user", content: "hi" }],
      responseFormat: "json",
    })
    expect(calls[0].url).toBe("https://api.example.com/v1/chat/completions")
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer sk-secret")
    expect(JSON.parse(calls[0].init.body as string).response_format).toEqual({
      type: "json_object",
    })
    expect(res.usage).toEqual({ promptTokens: 1, completionTokens: 2, totalTokens: 3 })
    expect(JSON.stringify(res.raw)).not.toContain("sk-secret")
  })

  it("proxy mode: targets the proxy and uses X-Forma-* headers, not Authorization", async () => {
    let seen: { url: string; headers: Record<string, string> } | undefined
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      model: "m1",
      apiKey: "sk-secret",
      mode: "proxy",
      proxyUrl: "http://127.0.0.1:8787/",
      fetch: async (url, init) => {
        seen = {
          url: String(url),
          headers: (init as RequestInit).headers as Record<string, string>,
        }
        return jsonResponse(200, ok)
      },
    })
    await provider.generate({ messages: [{ role: "user", content: "hi" }] })
    expect(seen?.url).toBe("http://127.0.0.1:8787/v1/chat/completions")
    expect(seen?.headers.Authorization).toBeUndefined()
    expect(seen?.headers["X-Forma-Api-Key"]).toBe("sk-secret")
    expect(seen?.headers["X-Forma-Base-Url"]).toBe("https://api.example.com/v1")
  })

  it("retries once without response_format when the server rejects it", async () => {
    const bodies: Array<Record<string, unknown>> = []
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      model: "m1",
      mode: "direct",
      fetch: async (_url, init) => {
        bodies.push(JSON.parse((init as RequestInit).body as string))
        return bodies.length === 1
          ? jsonResponse(400, "unsupported response_format")
          : jsonResponse(200, ok)
      },
    })
    await provider.generate({ messages: [], responseFormat: "json" })
    expect(bodies).toHaveLength(2)
    expect(bodies[0].response_format).toBeDefined()
    expect(bodies[1].response_format).toBeUndefined()
  })

  it("surfaces HTTP errors with redacted bodies", async () => {
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      model: "m1",
      mode: "direct",
      fetch: async () => jsonResponse(401, "bad key sk-abcdefghijklmnop"),
    })
    const error = await provider.generate({ messages: [] }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LLMError)
    expect((error as LLMError).kind).toBe("http")
    expect((error as LLMError).message).not.toContain("sk-abcdefghijklmnop")
  })

  it("times out and aborts", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        ;(init as RequestInit).signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        )
      })
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      model: "m1",
      mode: "direct",
      fetch: hang,
    })
    const timeout = await provider
      .generate({ messages: [], timeoutMs: 20 })
      .catch((e: unknown) => e)
    expect((timeout as LLMError).kind).toBe("timeout")

    const controller = new AbortController()
    const pending = provider.generate({ messages: [], signal: controller.signal, timeoutMs: 5000 })
    controller.abort()
    expect(((await pending.catch((e: unknown) => e)) as LLMError).kind).toBe("aborted")
  })
})
