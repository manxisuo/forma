import { reactive, ref } from "vue"
import type { GenerationDiagnostics } from "@/ai/generation/diagnostics"
import {
  createProvider,
  forgetApiKey,
  loadRememberedApiKey,
  loadSettings,
  rememberApiKey,
  saveSettings,
  type LlmSettings,
} from "@/ai/settings"
import type { LLMProvider } from "@/ai/providers/types"

const initialKey = loadRememberedApiKey()

/** Settings are persisted (non-secret); the key lives in memory unless "remember" is ticked. */
const settings = reactive<LlmSettings>(loadSettings())
const apiKey = ref(initialKey)
const rememberKey = ref(Boolean(initialKey))
const lastDiagnostics = ref<GenerationDiagnostics | null>(null)

function persist(): void {
  saveSettings({ ...settings })
  if (rememberKey.value && apiKey.value) rememberApiKey(apiKey.value)
  else forgetApiKey()
}

function buildProvider(): LLMProvider {
  return createProvider({ ...settings }, apiKey.value)
}

export function useLlmConfig() {
  return { settings, apiKey, rememberKey, lastDiagnostics, persist, buildProvider }
}
