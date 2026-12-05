<script setup lang="ts">
import { onBeforeUnmount, reactive, ref } from "vue"
import { createProvider, type LlmSettings } from "@/ai/settings"
import ModalShell from "@/shared/ui/ModalShell.vue"
import { useLlmConfig } from "./llm-config"

const emit = defineEmits<{ close: [] }>()
const config = useLlmConfig()

const draft = reactive<LlmSettings>({ ...config.settings })
const key = ref(config.apiKey.value)
const remember = ref(config.rememberKey.value)
const showKey = ref(false)
const testing = ref(false)
const testResult = ref<{ ok: boolean; message: string; latencyMs: number } | null>(null)
let controller: AbortController | undefined

function save() {
  Object.assign(config.settings, draft)
  config.apiKey.value = key.value
  config.rememberKey.value = remember.value
  config.persist()
  emit("close")
}

async function test() {
  testing.value = true
  testResult.value = null
  controller = new AbortController()
  try {
    const provider = createProvider({ ...draft }, key.value)
    testResult.value = provider.testConnection
      ? await provider.testConnection(controller.signal)
      : { ok: true, message: "该提供方没有连接测试", latencyMs: 0 }
  } finally {
    testing.value = false
    controller = undefined
  }
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <ModalShell title="模型设置" testid="settings-panel" @close="emit('close')">
    <fieldset class="group">
      <legend>提供方</legend>
      <label class="radio">
        <input v-model="draft.provider" type="radio" value="mock" data-testid="provider-mock" />
        <span>
          <strong>Mock</strong>
          — 本地关键词规则，<em>不是真实模型</em>，无需密钥（GitHub Pages 默认）
        </span>
      </label>
      <label class="radio">
        <input v-model="draft.provider" type="radio" value="openai-compatible" />
        <span><strong>OpenAI-compatible</strong> — Chat Completions 接口</span>
      </label>
    </fieldset>

    <template v-if="draft.provider === 'openai-compatible'">
      <fieldset class="group">
        <legend>连接方式</legend>
        <label class="radio">
          <input v-model="draft.mode" type="radio" value="proxy" />
          <span><strong>本地代理</strong>（推荐）— 浏览器 → <code>pnpm proxy</code> → API</span>
        </label>
        <label class="radio">
          <input v-model="draft.mode" type="radio" value="direct" />
          <span>
            <strong>直连</strong>（实验）— 浏览器直接请求 API；需要服务端允许
            CORS，密钥会暴露给页面脚本
          </span>
        </label>
      </fieldset>

      <label class="field">
        <span>Base URL（上游 API）</span>
        <input v-model="draft.baseUrl" type="url" autocomplete="off" />
      </label>
      <label v-if="draft.mode === 'proxy'" class="field">
        <span>本地代理地址</span>
        <input v-model="draft.proxyUrl" type="url" autocomplete="off" />
      </label>
      <label class="field">
        <span>模型</span>
        <input v-model="draft.model" type="text" autocomplete="off" />
      </label>

      <label class="field">
        <span>
          API Key
          <template v-if="draft.mode === 'proxy'">（可留空：代理读取 FORMA_LLM_API_KEY）</template>
        </span>
        <span class="row">
          <input
            v-model="key"
            :type="showKey ? 'text' : 'password'"
            autocomplete="off"
            spellcheck="false"
            data-testid="api-key"
          />
          <button type="button" class="ghost" @click="showKey = !showKey">
            {{ showKey ? "隐藏" : "显示" }}
          </button>
        </span>
      </label>
      <label class="check">
        <input v-model="remember" type="checkbox" />
        <span>
          在本标签页会话中记住密钥（sessionStorage，关闭标签页即清除）。
          <em>默认不勾选：密钥只保存在内存，刷新页面后需重新输入。</em>
        </span>
      </label>

      <label class="field">
        <span>超时（秒）</span>
        <input
          type="number"
          min="1"
          max="300"
          :value="Math.round(draft.timeoutMs / 1000)"
          @input="
            draft.timeoutMs =
              Math.max(1, Number(($event.target as HTMLInputElement).value) || 60) * 1000
          "
        />
      </label>

      <div class="row">
        <button type="button" :disabled="testing" @click="test">
          {{ testing ? "测试中…" : "测试连接" }}
        </button>
        <span
          v-if="testResult"
          role="status"
          :class="['test', testResult.ok ? 'ok' : 'bad']"
          data-testid="test-result"
        >
          {{ testResult.message }}（{{ testResult.latencyMs }} ms）
        </span>
      </div>
    </template>
    <p v-else class="muted" data-testid="mock-note">
      当前使用 Mock：只识别弹簧、三角形、TCP 等关键词，输出由本地规则生成，不会调用任何网络服务。
    </p>

    <div class="actions">
      <button type="button" class="primary" data-testid="save-settings" @click="save">保存</button>
      <button type="button" @click="emit('close')">取消</button>
    </div>
  </ModalShell>
</template>

<style scoped>
.group {
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 0.7rem 0.9rem 0.8rem;
  display: grid;
  gap: 0.55rem;
}

legend {
  padding: 0 0.4rem;
  font-size: 0.82rem;
  color: var(--ink-soft);
}

.radio,
.check {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  font-size: 0.92rem;
  line-height: 1.45;
}

.radio input,
.check input {
  margin-top: 0.3rem;
  accent-color: var(--accent);
}

.check em {
  display: block;
  color: var(--warn);
  font-style: normal;
  font-size: 0.84rem;
}

.field {
  display: grid;
  gap: 0.35rem;
  color: var(--ink-soft);
  font-size: 0.9rem;
}

input[type="text"],
input[type="url"],
input[type="password"],
input[type="number"] {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.6rem 0.75rem;
  background: #fffefb;
  color: var(--ink);
}

.row {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  flex-wrap: wrap;
}

.row input {
  flex: 1;
  min-width: 12rem;
}

button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.6rem 1.05rem;
}

button.primary {
  background: var(--accent);
  border-color: transparent;
  color: #f7fff9;
}

.actions {
  display: flex;
  gap: 0.6rem;
}

.test.ok {
  color: var(--ok);
}

.test.bad {
  color: var(--danger);
}

.muted {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.5;
}
</style>
