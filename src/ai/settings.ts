import { MockLLMProvider } from "./providers/mock"
import {
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_PROXY_URL,
  DEFAULT_TIMEOUT_MS,
  OpenAICompatibleProvider,
  type OpenAIConnectionMode,
} from "./providers/openai"
import type { LLMProvider } from "./providers/types"

export type ProviderChoice = "mock" | "openai-compatible"

/** Non-secret settings. The API key is intentionally not part of this type. */
export interface LlmSettings {
  provider: ProviderChoice
  mode: OpenAIConnectionMode
  baseUrl: string
  model: string
  proxyUrl: string
  timeoutMs: number
}

export const SETTINGS_STORAGE_KEY = "forma.llm.settings.v1"
export const KEY_STORAGE_KEY = "forma.llm.session-key.v1"

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: "mock",
  mode: "proxy",
  baseUrl: DEFAULT_OPENAI_BASE_URL,
  model: "gpt-4o-mini",
  proxyUrl: DEFAULT_PROXY_URL,
  timeoutMs: DEFAULT_TIMEOUT_MS,
}

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

function defaultLocal(): StorageLike | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}

function defaultSession(): StorageLike | undefined {
  try {
    return typeof sessionStorage === "undefined" ? undefined : sessionStorage
  } catch {
    return undefined
  }
}

function sanitize(input: unknown): LlmSettings {
  const base = { ...DEFAULT_SETTINGS }
  if (!input || typeof input !== "object") return base
  const raw = input as Record<string, unknown>
  const str = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim() ? value.trim() : fallback
  return {
    provider: raw.provider === "openai-compatible" ? "openai-compatible" : "mock",
    mode: raw.mode === "direct" ? "direct" : "proxy",
    baseUrl: str(raw.baseUrl, base.baseUrl),
    model: str(raw.model, base.model),
    proxyUrl: str(raw.proxyUrl, base.proxyUrl),
    timeoutMs:
      typeof raw.timeoutMs === "number" && raw.timeoutMs >= 1000 && raw.timeoutMs <= 300_000
        ? raw.timeoutMs
        : base.timeoutMs,
  }
}

export function loadSettings(storage: StorageLike | undefined = defaultLocal()): LlmSettings {
  if (!storage) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY)
    return raw ? sanitize(JSON.parse(raw)) : { ...DEFAULT_SETTINGS }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(
  settings: LlmSettings,
  storage: StorageLike | undefined = defaultLocal(),
): void {
  if (!storage) return
  // Explicit field copy: guarantees no stray `apiKey` property is persisted.
  const { provider, mode, baseUrl, model, proxyUrl, timeoutMs } = settings
  storage.setItem(
    SETTINGS_STORAGE_KEY,
    JSON.stringify({ provider, mode, baseUrl, model, proxyUrl, timeoutMs }),
  )
}

/** Opt-in only. sessionStorage (cleared when the tab closes), never localStorage. */
export function rememberApiKey(
  key: string,
  storage: StorageLike | undefined = defaultSession(),
): void {
  if (!storage) return
  if (key) storage.setItem(KEY_STORAGE_KEY, key)
  else storage.removeItem(KEY_STORAGE_KEY)
}

export function loadRememberedApiKey(storage: StorageLike | undefined = defaultSession()): string {
  try {
    return storage?.getItem(KEY_STORAGE_KEY) ?? ""
  } catch {
    return ""
  }
}

export function forgetApiKey(storage: StorageLike | undefined = defaultSession()): void {
  storage?.removeItem(KEY_STORAGE_KEY)
}

export const MOCK_DELAY_MS = 350

export function createProvider(settings: LlmSettings, apiKey: string): LLMProvider {
  if (settings.provider === "mock") return new MockLLMProvider({ delayMs: MOCK_DELAY_MS })
  return new OpenAICompatibleProvider({
    baseUrl: settings.baseUrl,
    model: settings.model,
    apiKey,
    mode: settings.mode,
    proxyUrl: settings.proxyUrl,
    timeoutMs: settings.timeoutMs,
  })
}
