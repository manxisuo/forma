<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from "vue"
import {
  ObjectEvolutionService,
  type EvolutionResult,
  type EvolutionStage,
} from "@/ai/evolution/service"
import type { DeclarativeState } from "@/core/declarative/types"
import ModalShell from "@/shared/ui/ModalShell.vue"
import EvolutionDiffView from "./EvolutionDiffView.vue"
import EvolutionPreviewStage from "./EvolutionPreviewStage.vue"
import { useLlmConfig } from "./llm-config"
import { useObjectStore } from "./object-store"

/**
 * Evolve an existing library object: describe the change -> preview (diff + isolated
 * before/after) -> confirm or reject. The live object is only touched by 「确认应用修改」,
 * which re-checks the revision and validates again before swapping state.
 */
const props = defineProps<{ objectId: string }>()
const emit = defineEmits<{ close: []; applied: [revision: number]; "open-settings": [] }>()

const { settings, buildProvider } = useLlmConfig()
const store = useObjectStore()

const instance = computed(() => store.instances.value.find((item) => item.id === props.objectId))
const isDeclarative = computed(() => instance.value?.objectType === "declarative")

const EXAMPLES: Record<string, Array<{ label: string; text: string }>> = {
  declarative: [
    { label: "绿灯改成 30 秒", text: "把绿灯时长改成 30 秒" },
    { label: "绿灯闪烁", text: "让绿灯在最后几秒闪烁" },
    { label: "超出范围（会被拒绝）", text: "把绿灯时长改成 90 秒" },
  ],
  "spring-oscillator": [
    { label: "质量改成 2kg", text: "把质量改成 2kg" },
    { label: "加大阻尼", text: "把阻尼系数改成 1.5" },
  ],
  triangle: [{ label: "显示辅助标注", text: "让三角形显示辅助标注" }],
  "tcp-state-machine": [{ label: "新增状态（不支持）", text: "给 TCP 增加一个新状态" }],
}
const examples = computed(() => EXAMPLES[instance.value?.objectType ?? ""] ?? [])

const STAGE_LABELS: Record<EvolutionStage, string> = {
  preparing: "准备请求",
  requesting: "正在请求模型",
  parsing: "解析模型响应",
  validating: "在副本上应用并校验修改",
  repairing: "修改不合规，正在请求修复（最多 1 次）",
  preview: "已生成预览",
  failed: "生成失败",
  cancelled: "已取消",
}

const providerLabel = computed(() =>
  settings.provider === "mock"
    ? "Mock（本地关键词规则，不是真实模型）"
    : `OpenAI-compatible · ${settings.model} · ${settings.mode === "proxy" ? "本地代理" : "直连（实验）"}`,
)

const request = ref("")
const running = ref(false)
const stage = ref<EvolutionStage | null>(null)
// shallowRef: results hold frozen definitions and plain patches; deep proxies would break cloning.
const result = shallowRef<EvolutionResult | null>(null)
const applyError = ref("")
const view = ref<"after" | "before">("after")
/** Live state at generation time, for the "before" preview. */
const beforeState = shallowRef<DeclarativeState | null>(null)
let controller: AbortController | undefined

const preview = computed(() => (result.value?.status === "preview" ? result.value : null))
const afterState = computed(() =>
  preview.value && isDeclarative.value
    ? (preview.value.candidate.candidateState as DeclarativeState)
    : null,
)

async function generate() {
  const current = instance.value
  if (!current || running.value || !request.value.trim()) return
  running.value = true
  result.value = null
  applyError.value = ""
  stage.value = "preparing"
  controller = new AbortController()
  beforeState.value =
    current.objectType === "declarative" ? structuredClone(current.state as DeclarativeState) : null
  const service = new ObjectEvolutionService(buildProvider())
  try {
    result.value = await service.evolve(
      {
        id: current.id,
        objectType: current.objectType,
        name: current.name,
        revision: current.revision,
        state: current.state,
      },
      request.value,
      {
        signal: controller.signal,
        timeoutMs: settings.timeoutMs,
        model: settings.provider === "mock" ? undefined : settings.model,
        onStage: (next) => {
          stage.value = next
        },
      },
    )
    view.value = "after"
  } finally {
    running.value = false
    controller = undefined
  }
}

function cancel() {
  controller?.abort()
}

function confirm() {
  if (!preview.value) return
  applyError.value = ""
  const applied = store.applyEvolution(props.objectId, preview.value.patch, "llm-evolution")
  if (!applied.ok) {
    applyError.value = applied.message
    return
  }
  emit("applied", applied.revision)
}

function editRequest() {
  result.value = null
  stage.value = null
  applyError.value = ""
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <ModalShell
    v-if="instance"
    :title="`修改对象：${instance.name}`"
    testid="evolve-panel"
    wide
    @close="emit('close')"
  >
    <p class="provider" data-testid="evolve-provider">
      当前模型：<strong>{{ providerLabel }}</strong>
      <button type="button" class="link" @click="emit('open-settings')">模型设置</button>
      <span class="mono rev" data-testid="evolve-base-revision"
        >基于 revision {{ instance.revision }}</span
      >
    </p>

    <template v-if="!result">
      <label class="field">
        <span>描述想怎么修改这个对象（只会生成修改补丁，不会重写整个对象）</span>
        <textarea
          v-model="request"
          rows="3"
          data-testid="evolve-request-input"
          placeholder="例如：把绿灯时长改成 30 秒"
          :disabled="running"
        />
      </label>
      <div class="chips" aria-label="示例">
        <button
          v-for="example in examples"
          :key="example.label"
          type="button"
          class="chip"
          :disabled="running"
          @click="request = example.text"
        >
          {{ example.label }}
        </button>
      </div>
      <p v-if="stage && running" class="stage" role="status" data-testid="evolve-stage">
        {{ STAGE_LABELS[stage] }}…
      </p>
      <div class="actions">
        <button
          type="button"
          class="primary"
          data-testid="evolve-generate"
          :disabled="running || !request.trim()"
          @click="generate"
        >
          生成修改预览
        </button>
        <button v-if="running" type="button" @click="cancel">取消生成</button>
        <button v-else type="button" @click="emit('close')">关闭</button>
      </div>
    </template>

    <section v-else class="result" data-testid="evolve-result">
      <template v-if="preview">
        <header>
          <p class="kicker">
            {{ preview.kind === "partial" ? "部分支持 · 请确认是否接受" : "修改预览" }}
            · 尚未应用，当前对象不受影响
          </p>
          <h3 data-testid="evolve-summary">{{ preview.patch.summary }}</h3>
          <p v-if="preview.understanding" class="muted" data-testid="evolve-understanding">
            {{ preview.understanding }}
          </p>
        </header>

        <ul v-if="preview.plan.length" class="notes" data-testid="evolve-plan">
          <li v-for="step in preview.plan" :key="step">{{ step }}</li>
        </ul>

        <div class="split">
          <div>
            <h4>差异</h4>
            <EvolutionDiffView :diff="preview.candidate.diff" />
          </div>
          <div v-if="isDeclarative && beforeState && afterState">
            <div class="toggle" role="group" aria-label="修改前后对比">
              <button
                type="button"
                :class="{ active: view === 'before' }"
                data-testid="evolve-view-before"
                @click="view = 'before'"
              >
                修改前
              </button>
              <button
                type="button"
                :class="{ active: view === 'after' }"
                data-testid="evolve-view-after"
                @click="view = 'after'"
              >
                修改后
              </button>
            </div>
            <EvolutionPreviewStage
              v-if="view === 'before'"
              :key="'before'"
              :state="beforeState"
              label="修改前（隔离预览）"
            />
            <EvolutionPreviewStage
              v-else
              :key="'after'"
              :state="afterState"
              label="修改后（隔离预览）"
            />
            <p class="muted small">
              预览使用独立的临时运行时，运行或点击不会影响原对象。应用后对象会暂停，保留当前状态与参数。
            </p>
          </div>
        </div>

        <div v-if="preview.assumptions.length">
          <h4>假设</h4>
          <ul class="notes">
            <li v-for="item in preview.assumptions" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div v-if="preview.warnings.length" class="warn">
          <h4>警告</h4>
          <ul class="notes">
            <li v-for="item in preview.warnings" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div v-if="preview.unsupported.length" class="warn">
          <h4>未支持的部分</h4>
          <ul class="notes">
            <li v-for="item in preview.unsupported" :key="item">{{ item }}</li>
          </ul>
        </div>

        <p v-if="applyError" class="error" role="alert" data-testid="evolve-error">
          无法应用：{{ applyError }}
        </p>
        <div class="actions">
          <button
            type="button"
            class="primary"
            data-testid="evolve-confirm"
            :disabled="preview.candidate.diff.changeCount === 0"
            @click="confirm"
          >
            确认应用修改
          </button>
          <button type="button" data-testid="evolve-reject" @click="emit('close')">拒绝</button>
          <button type="button" @click="editRequest">重新描述</button>
        </div>
      </template>

      <template v-else-if="result.status === 'unsupported'">
        <p class="kicker">暂不支持</p>
        <p class="message" data-testid="evolve-unsupported">{{ result.reason }}</p>
        <ul v-if="result.suggestions.length" class="notes">
          <li v-for="item in result.suggestions" :key="item">{{ item }}</li>
        </ul>
        <div class="actions"><button type="button" @click="editRequest">重新描述</button></div>
      </template>

      <template v-else-if="result.status === 'clarification'">
        <p class="kicker">需要澄清</p>
        <p class="message" data-testid="evolve-clarification">{{ result.question }}</p>
        <div class="actions"><button type="button" @click="editRequest">补充说明</button></div>
      </template>

      <template v-else-if="result.status === 'cancelled'">
        <p class="kicker">已取消</p>
        <div class="actions"><button type="button" @click="editRequest">返回</button></div>
      </template>

      <template v-else>
        <p class="kicker error">生成失败</p>
        <p class="message" data-testid="evolve-failed">
          {{ result.status === "failed" ? result.error : "" }}
        </p>
        <p class="muted">对象未被修改。可调整描述或检查模型设置后重试。</p>
        <div class="actions">
          <button type="button" @click="editRequest">重新描述</button>
          <button type="button" @click="emit('open-settings')">模型设置</button>
        </div>
      </template>
    </section>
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

.rev {
  margin-left: auto;
  font-size: 0.8rem;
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

.chips,
.actions {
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
  letter-spacing: 0.06em;
  color: var(--ink-soft);
}

.kicker.error,
.error {
  color: var(--danger);
}

h3 {
  margin: 0.1rem 0 0;
  font-family: var(--font-display);
  font-size: 1.4rem;
  font-weight: 560;
}

h4 {
  margin: 0 0 0.4rem;
  font-size: 0.86rem;
  font-weight: 560;
  color: var(--ink-soft);
}

.muted,
.message {
  margin: 0;
  color: var(--ink-soft);
  line-height: 1.5;
}

.small {
  font-size: 0.8rem;
  margin-top: 0.4rem;
}

.message {
  color: var(--ink);
}

.notes {
  margin: 0;
  padding-left: 1.1rem;
  display: grid;
  gap: 0.25rem;
  color: var(--ink-soft);
  font-size: 0.9rem;
}

.warn h4,
.warn .notes {
  color: var(--warn);
}

.split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}

.toggle {
  display: inline-flex;
  border: 1px solid var(--line);
  border-radius: 999px;
  overflow: hidden;
  margin-bottom: 0.5rem;
}

.toggle button {
  border: 0;
  background: transparent;
  padding: 0.3rem 1rem;
  font-size: 0.86rem;
}

.toggle button.active {
  background: #12241d;
  color: #f4fff8;
}

@media (max-width: 760px) {
  .split {
    grid-template-columns: 1fr;
  }
}
</style>
