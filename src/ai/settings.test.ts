import { describe, expect, it } from "vitest"
import {
  DEFAULT_SETTINGS,
  KEY_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  forgetApiKey,
  loadRememberedApiKey,
  loadSettings,
  rememberApiKey,
  saveSettings,
  type StorageLike,
} from "./settings"

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

describe("llm settings", () => {
  it("defaults to the mock provider", () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.provider).toBe("mock")
  })

  it("round-trips non-secret settings and never stores an api key", () => {
    const storage = memory()
    const withKey = { ...DEFAULT_SETTINGS, provider: "openai-compatible" as const, apiKey: "sk-x" }
    saveSettings(withKey, storage)
    expect(storage.data.get(SETTINGS_STORAGE_KEY)).not.toContain("sk-x")
    expect(loadSettings(storage).provider).toBe("openai-compatible")
  })

  it("sanitizes garbage", () => {
    const storage = memory()
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ provider: 7, timeoutMs: -1, model: "" }))
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })

  it("remembers the key only on explicit request, in the supplied (session) storage", () => {
    const session = memory()
    expect(loadRememberedApiKey(session)).toBe("")
    rememberApiKey("sk-test", session)
    expect(session.data.get(KEY_STORAGE_KEY)).toBe("sk-test")
    forgetApiKey(session)
    expect(loadRememberedApiKey(session)).toBe("")
  })
})
