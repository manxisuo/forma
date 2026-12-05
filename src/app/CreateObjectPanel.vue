<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue"
import type { GenerationStage } from "@/ai/generation/diagnostics"
import { ObjectGenerationService, type GenerationResult } from "@/ai/generation/service"
import { getObjectType } from "@/core/object/type-registry"
import ModalShell from "@/shared/ui/ModalShell.vue"
import AiDiagnosticsPanel from "./AiDiagnosticsPanel.vue"
import { useLlmConfig } from "./llm-config"
import { useObjectStore } from "./object-store"

const emit = defineEmits<{ close: []; created: [id: string]; "open-settings": [] }>()

const { settings, lastDiagnostics, buildProvider } = useLlmConfig()
const store = useObjectStore()

const EXAMPLES = [
  { label: "弹簧 + 机械能", text: "创建质量 2kg、劲度 15、显示机械能的弹簧振子" },
  { label: "等边三角形", text: "创建一个等边三角形，边长 220" },
  { label: "TCP 客户端握手", text: "创建 TCP 客户端握手实验" },
  { label: "交通信号灯", text: "创建一个交通信号灯" },
  { label: "不支持的需求", text: "创建三维太阳系模拟器" },
]

const STAGE_LABELS: Record<GenerationStage, string> = {
  preparing: "准备请求",
  requesting: "正在请求模型",
  parsing: "解析模型响应",
  validating: "校验蓝图 / 定义并构建对象",
  repairing: "输出不合规，正在请求修复（最多 1 次）",
  preview: "已生成预览",
  failed: "生成失败",
  cancelled: "已取消",
}

const request = ref("")
const running = ref(false)
const stage = ref<GenerationStage | null>(null)
const result = ref<GenerationResult | null>(null)
let controller: AbortController | undefined

const providerLabel = computed(() =>
  settings.provider === "mock"
    ? "Mock（本地关键词规则，不是真实模型）"
    : `OpenAI-compatible · ${settings.model} · ${settings.mode === "proxy" ? "本地代理" : "直连（实验）"}`,
)

const typeName = computed(() => {
  const current = result.value
  if (current?.status !== "preview") return ""
  if (current.target === "declarative") return "声明式对象"
  return getObjectType(current.creation.objectType)?.name ?? current.creation.objectType
})

const definitionJson = computed(() =>
  result.value?.status === "preview" && result.value.target === "declarative"
    ? JSON.stringify(result.value.definition, null, 2)
    : "",
)

const paramRows = computed(() => {
  if (result.value?.status !== "preview" || result.value.target !== "existing") return []
  const { blueprint } = result.value
  return [
    ...Object.entries(blueprint.parameters).map(([key, value]) => ({
      group: "参数",
      key,
      value: formatValue(value),
    })),
    ...Object.entries(blueprint.initialConditions ?? {}).map(([key, value]) => ({
      group: "初始条件",
      key,
      value: formatValue(value),
    })),
  ]
})

function formatValue(value: unknown): string {
  return typeof value === "object" ? JSON.stringify(value) : String(value)
}

async function generate() {
  if (running.value || !request.value.trim()) return
  running.value = true
  result.value = null
  stage.value = "preparing"
  controller = new AbortController()
  const service = new ObjectGenerationService(buildProvider())
  try {
    const outcome = await service.generate(request.value, {
      signal: controller.signal,
      timeoutMs: settings.timeoutMs,
      model: settings.provider === "mock" ? undefined : settings.model,
      onStage: (next) => {
        stage.value = next
      },
    })
    result.value = outcome
    lastDiagnostics.value = outcome.diagnostics
  } finally {
    running.value = false
    controller = undefined
  }
}

function cancel() {
  controller?.abort()
}

function confirm() {
  if (result.value?.status !== "preview") return
  const instance =
    result.value.target === "declarative"
      ? store.addFromDeclarative(result.value.creation)
      : store.addFromCreation(result.value.creation)
  emit("created", instance.id)
}

function editRequest() {
  result.value = null
  stage.value = null
}

function useExample(text: string) {
  request.value = text
  result.value = null
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <ModalShell title="创建对象" testid="create-panel" @close="emit('close')">
    <p class="provider" data-testid="provider-label">
      当前模型：<strong>{{ providerLabel }}</strong>
      <button type="button" class="link" @click="emit('open-settings')">模型设置</button>
    </p>

    <template v-if="!result">
      <label class="field">
        <span>用自然语言描述想要的对象</span>
        <textarea
          v-model="request"
          rows="4"
          data-testid="request-input"
          placeholder="例如：创建质量 2kg、劲度 15 的弹簧振子，显示机械能"
          :disabled="running"
        />
      </label>

      <div class="chips" aria-label="示例">
        <button
          v-for="example in EXAMPLES"
          :key="example.label"
          type="button"
          class="chip"
          :disabled="running"
          @click="useExample(example.text)"
        >
          {{ example.label }}
        </button>
      </div>

      <p v-if="stage && running" class="stage" role="status" data-testid="generation-stage">
        {{ STAGE_LABELS[stage] }}…
      </p>

      <div class="actions">
        <button
          type="button"
          class="primary"
          data-testid="generate"
          :disabled="running || !request.trim()"
          @click="generate"
        >
          生成
        </button>
        <button v-if="running" type="button" data-testid="cancel-generation" @click="cancel">
          取消生成
        </button>
        <button v-else type="button" @click="emit('close')">关闭</button>
      </div>
    </template>

    <section v-else class="result" data-testid="generation-result">
      <template v-if="result.status === 'preview'">
        <header class="preview-head">
          <div>
            <p class="kicker">
              {{ result.kind === "partial" ? "部分支持 · 请确认是否接受" : "生成预览" }}
            </p>
            <h3 data-testid="preview-name">{{ result.creation.name }}</h3>
            <p class="meta">
              <span class="mono">{{ result.creation.objectType }}</span> · {{ typeName }}
            </p>
          </div>
        </header>

        <div
          v-if="result.target === 'declarative'"
          class="declarative"
          data-testid="declarative-preview"
        >
          <p class="muted">{{ result.summary.description }}</p>
          <div class="grid">
            <div>
              <h4>状态（{{ result.summary.counts.states }}）</h4>
              <ul class="tags" data-testid="preview-states">
                <li v-for="state in result.summary.states" :key="state.id">
                  {{ state.label }} <span class="mono">{{ state.id }}</span>
                </li>
              </ul>
            </div>
            <div>
              <h4>行为（{{ result.summary.behaviors.length }}）</h4>
              <ul class="tags" data-testid="preview-behaviors">
                <li v-for="behavior in result.summary.behaviors" :key="behavior.id">
                  {{ behavior.label }}
                </li>
              </ul>
            </div>
          </div>
          <div>
            <h4>关键参数</h4>
            <ul v-if="result.summary.parameters.length" class="kv" data-testid="preview-parameters">
              <li v-for="param in result.summary.parameters" :key="param.key">
                <span
                  >{{ param.label }} <span class="mono">{{ param.key }}</span></span
                >
                <span>{{ param.value }}{{ param.unit ? ` ${param.unit}` : "" }}</span>
              </li>
            </ul>
            <p v-else class="muted">（无可调参数）</p>
          </div>
          <p class="muted" data-testid="preview-counts">
            {{ result.summary.counts.transitions }} 条转移 ·
            {{ result.summary.counts.events }} 个事件 · {{ result.summary.counts.timers }} 个定时器
            · {{ result.summary.counts.computed }} 个计算量
          </p>
          <details class="raw">
            <summary>原始定义 JSON（开发者）</summary>
            <pre class="mono" data-testid="preview-definition-json">{{ definitionJson }}</pre>
          </details>
        </div>

        <div v-else class="grid">
          <div>
            <h4>蓝图参数</h4>
            <ul v-if="paramRows.length" class="kv">
              <li v-for="row in paramRows" :key="row.group + row.key">
                <span class="mono">{{ row.key }}</span>
                <span>{{ row.value }}</span>
              </li>
            </ul>
            <p v-else class="muted">（未指定，使用默认值）</p>
          </div>
          <div>
            <h4>启用能力</h4>
            <ul class="tags">
              <li v-for="cap in result.creation.capabilities" :key="cap" class="mono">{{ cap }}</li>
            </ul>
          </div>
        </div>

        <div v-if="result.assumptions.length">
          <h4>假设</h4>
          <ul class="notes">
            <li v-for="item in result.assumptions" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div v-if="result.warnings.length" class="warn">
          <h4>警告</h4>
          <ul class="notes">
            <li v-for="item in result.warnings" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div v-if="result.unsupported.length" class="warn">
          <h4>未支持的部分</h4>
          <ul class="notes">
            <li v-for="item in result.unsupported" :key="item">{{ item }}</li>
          </ul>
        </div>

        <div class="actions">
          <button type="button" class="primary" data-testid="confirm-create" @click="confirm">
            确认创建
          </button>
          <button type="button" @click="editRequest">修改需求</button>
          <button type="button" @click="emit('close')">取消</button>
        </div>
      </template>

      <template v-else-if="result.status === 'unsupported'">
        <p class="kicker">暂不支持</p>
        <p class="message" data-testid="unsupported-reason">{{ result.reason }}</p>
        <ul v-if="result.suggestions.length" class="notes">
          <li v-for="item in result.suggestions" :key="item">{{ item }}</li>
        </ul>
        <div class="actions">
          <button type="button" @click="editRequest">修改需求</button>
        </div>
      </template>

      <template v-else-if="result.status === 'clarification'">
        <p class="kicker">需要澄清</p>
        <p class="message" data-testid="clarification-question">{{ result.question }}</p>
        <div class="actions">
          <button type="button" @click="editRequest">补充需求</button>
        </div>
      </template>

      <template v-else-if="result.status === 'cancelled'">
        <p class="kicker">已取消</p>
        <div class="actions">
          <button type="button" @click="editRequest">返回</button>
        </div>
      </template>

      <template v-else>
        <p class="kicker error">生成失败</p>
        <p class="message" data-testid="generation-error">{{ result.error }}</p>
        <p class="muted">已有对象不受影响。可检查模型设置后重试。</p>
        <div class="actions">
          <button type="button" @click="editRequest">修改需求</button>
          <button type="button" @click="emit('open-settings')">模型设置</button>
        </div>
      </template>
    </section>

    <AiDiagnosticsPanel :diagnostics="lastDiagnostics" />
  </ModalShell>
</template>

<style scoped>
.provider {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.92rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: baseline;
}

.provider strong {
  color: var(--ink);
  font-weight: 560;
}

.link {
  border: 0;
  background: none;
  color: var(--accent);
  text-decoration: underline;
  padding: 0;
}

.field {
  display: grid;
  gap: 0.4rem;
  color: var(--ink-soft);
  font-size: 0.92rem;
}

textarea {
  width: 100%;
  resize: vertical;
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 0.75rem 0.85rem;
  font: inherit;
  color: var(--ink);
  background: #fffefb;
}

textarea:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.chip {
  border: 1px solid var(--line);
  background: var(--accent-soft);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.35rem 0.8rem;
  font-size: 0.86rem;
}

.stage {
  margin: 0;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.86rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.actions button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.65rem 1.1rem;
}

.actions button.primary {
  background: var(--accent);
  border-color: transparent;
  color: #f7fff9;
}

.result {
  display: grid;
  gap: 0.95rem;
}

.kicker {
  margin: 0;
  font-size: 0.78rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-soft);
}

.kicker.error {
  color: var(--danger);
}

h3 {
  margin: 0.1rem 0 0;
  font-family: var(--font-display);
  font-size: 1.5rem;
  font-weight: 560;
}

h4 {
  margin: 0 0 0.4rem;
  font-size: 0.86rem;
  font-weight: 560;
  color: var(--ink-soft);
}

.meta,
.muted {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
}

.message {
  margin: 0;
  line-height: 1.5;
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.kv,
.notes,
.tags {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.3rem;
  font-size: 0.9rem;
}

.kv li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  border-bottom: 1px dashed var(--line);
  padding-bottom: 0.25rem;
}

.notes {
  list-style: disc;
  padding-left: 1.1rem;
  color: var(--ink-soft);
  line-height: 1.45;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.tags li {
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 0.15rem 0.6rem;
  font-size: 0.78rem;
  background: var(--accent-soft);
}

.warn h4,
.warn .notes {
  color: var(--warn);
}

.declarative {
  display: grid;
  gap: 0.8rem;
}

.raw summary {
  cursor: pointer;
  color: var(--ink-soft);
  font-size: 0.86rem;
}

.raw pre {
  max-height: 16rem;
  overflow: auto;
  margin: 0.5rem 0 0;
  padding: 0.7rem;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fffefb;
  font-size: 0.76rem;
}

@media (max-width: 640px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
