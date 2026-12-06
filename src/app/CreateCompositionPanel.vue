<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue"
import type {
  CompositionObjectProgress,
  CompositionStage,
} from "@/ai/composition/diagnostics"
import {
  CompositionGenerationService,
  type CompositionGenerationResult,
} from "@/ai/composition/service"
import type { CompositeInstanceState, CompositeObjectDefinition } from "@/core/composition/types"
import ModalShell from "@/shared/ui/ModalShell.vue"
import CandidateCompositionPreview from "./CandidateCompositionPreview.vue"
import CompositionDiagnosticsPanel from "./CompositionDiagnosticsPanel.vue"
import { useLlmConfig } from "./llm-config"
import { useObjectStore } from "./object-store"

const emit = defineEmits<{
  close: []
  created: [payload: { definition: CompositeObjectDefinition; state: CompositeInstanceState }]
  "open-settings": []
}>()

const { settings, buildProvider } = useLlmConfig()
const objectStore = useObjectStore()

type PreviewHost = {
  getSnapshot: () => CompositeInstanceState | null
  isRunning: () => boolean
  pauseForHandoff: () => void
}

/** Acceptance scenarios for Phase 4-A real-model checks. */
const EXAMPLES = [
  {
    label: "温度控制（复用）",
    text: "创建一个温度控制系统，包含温度传感器、温控器和风扇。温度超过 30℃ 开启风扇，低于 26℃ 关闭风扇。优先复用已有模板。",
  },
  {
    label: "湿度控制器（生成）",
    text: "创建一个湿度控制系统：湿度传感器、湿度控制器、加湿器。湿度低于 40% 启动加湿，高于 60% 停止。湿度控制器需要新生成（不要只复用温控器）。",
  },
  {
    label: "三对象温控",
    text: "用三个对象组成温度控制系统：温度传感器、温控器、风扇。传感器输出温度，温控器滞回控制风扇。",
  },
  {
    label: "车灯+行人灯",
    text: "创建车灯与行人灯协作的交通路口系统",
  },
  {
    label: "智能温室",
    text: "创建一个智能温室，监测温度和湿度，根据阈值控制风扇和灌溉系统，并显示各对象状态。",
  },
  {
    label: "不支持",
    text: "创建三维太阳系流体模拟系统",
  },
]

const STAGE_LABELS: Record<CompositionStage, string> = {
  preparing: "准备请求",
  planning: "正在规划系统",
  "plan-validating": "校验组合规划",
  materializing: "物化子对象",
  resolving: "解析端口与连接",
  validating: "校验组合并构建预览",
  repairing: "规划不合规，正在请求修复",
  preview: "已生成候选预览",
  failed: "生成失败",
  cancelled: "已取消",
}

const request = ref("")
const running = ref(false)
const stage = ref<CompositionStage | null>(null)
const objectProgress = ref<CompositionObjectProgress | null>(null)
const result = ref<CompositionGenerationResult | null>(null)
const previewHost = ref<PreviewHost | null>(null)
const confirmError = ref("")
let controller: AbortController | undefined

const providerLabel = computed(() =>
  settings.provider === "mock"
    ? "Mock（本地关键词规则，不是真实模型）"
    : `OpenAI-compatible · ${settings.model} · ${settings.mode === "proxy" ? "本地代理" : "直连（实验）"}`,
)

const stageDetail = computed(() => {
  if (!stage.value) return ""
  const base = STAGE_LABELS[stage.value]
  const current = objectProgress.value
  if (stage.value === "materializing" && current) {
    return `${base}：${current.index + 1}/${current.total} ${current.name} (${current.source})`
  }
  return base
})

async function generate() {
  if (running.value || !request.value.trim()) return
  running.value = true
  confirmError.value = ""
  result.value = null
  previewHost.value = null
  stage.value = "preparing"
  objectProgress.value = null
  controller = new AbortController()
  const provider = buildProvider()
  const service = new CompositionGenerationService(provider)
  try {
    const outcome = await service.generate(request.value, {
      signal: controller.signal,
      timeoutMs: settings.timeoutMs,
      model: settings.provider === "mock" ? undefined : settings.model,
      libraryDefinitions: objectStore.listDeclarativeDefinitions(),
      onStage: (next) => {
        stage.value = next
      },
      onObjectProgress: (info) => {
        objectProgress.value = info
      },
    })
    result.value = outcome
  } finally {
    running.value = false
    objectProgress.value = null
    controller = undefined
  }
}

function cancel() {
  controller?.abort()
}

function confirmLeavingPreview(): boolean {
  if (previewHost.value?.isRunning()) {
    return window.confirm("候选系统仍在运行，退出将销毁当前预览。")
  }
  return true
}

function requestClose() {
  if (!confirmLeavingPreview()) return
  emit("close")
}

function confirm() {
  if (result.value?.status !== "preview") return
  confirmError.value = ""
  const host = previewHost.value
  host?.pauseForHandoff()
  const live = host?.getSnapshot() ?? null
  const state = live ?? result.value.previewState
  try {
    emit("created", {
      definition: state.definition,
      state,
    })
  } catch (error) {
    confirmError.value =
      error instanceof Error ? error.message : "确认创建失败，候选预览仍保留，可重试或取消。"
  }
}

function editRequest() {
  if (!confirmLeavingPreview()) return
  result.value = null
  previewHost.value = null
  stage.value = null
  objectProgress.value = null
  confirmError.value = ""
}

function useExample(text: string) {
  request.value = text
  result.value = null
  previewHost.value = null
  confirmError.value = ""
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <ModalShell title="AI 创建系统" testid="create-composition-panel" wide @close="requestClose">
    <p class="provider" data-testid="composition-provider-label">
      当前模型：<strong>{{ providerLabel }}</strong>
      <button type="button" class="link" @click="emit('open-settings')">模型设置</button>
    </p>

    <template v-if="!result">
      <label class="field">
        <span>用自然语言描述想要的组合系统</span>
        <textarea
          v-model="request"
          rows="5"
          data-testid="composition-request-input"
          placeholder="例如：创建一个温度控制系统，包含传感器、温控器和风扇…"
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

      <p v-if="stage && running" class="stage" role="status" data-testid="composition-stage">
        {{ stageDetail }}…
      </p>
      <p class="provider-hint mono" data-testid="composition-provider-id-hint">
        provider={{ settings.provider }} ·
        {{ settings.provider === "mock" ? "mock-heuristic" : settings.model }}
      </p>

      <div class="actions">
        <button
          type="button"
          class="primary"
          data-testid="generate-composition"
          :disabled="running || !request.trim()"
          @click="generate"
        >
          生成系统规划
        </button>
        <button
          v-if="running"
          type="button"
          data-testid="cancel-composition-generation"
          @click="cancel"
        >
          取消
        </button>
        <button v-else type="button" @click="requestClose">关闭</button>
      </div>
    </template>

    <section v-else class="result" data-testid="composition-generation-result">
      <template v-if="result.status === 'preview'">
        <header class="preview-head">
          <p class="kicker">
            {{ result.kind === "partial" ? "部分支持 · 请确认是否接受" : "组合候选预览" }}
          </p>
          <h3 data-testid="composition-preview-name">{{ result.summary.name }}</h3>
          <p class="muted">{{ result.summary.description }}</p>
          <p class="meta" data-testid="composition-understanding">{{ result.understanding }}</p>
        </header>

        <div class="grid">
          <div>
            <h4>对象（{{ result.summary.objects.length }}）</h4>
            <ul class="kv" data-testid="composition-preview-objects">
              <li v-for="object in result.summary.objects" :key="object.childId">
                <div class="object-row">
                  <span>
                    {{ object.label }}
                    <span class="mono">{{ object.source }}{{ object.reuseRef ? `:${object.reuseRef}` : "" }}</span>
                  </span>
                  <span>{{ object.portCount }} 端口</span>
                </div>
                <pre
                  v-if="object.reuseNote"
                  class="reuse-note"
                  data-testid="composition-reuse-note"
                >{{ object.reuseNote }}</pre>
              </li>
            </ul>
          </div>
          <div>
            <h4>连接（{{ result.summary.connections.length }}）</h4>
            <ul class="notes" data-testid="composition-preview-connections">
              <li v-for="connection in result.summary.connections" :key="connection.id">
                <span class="mono">{{ connection.type }}</span>
                {{ connection.from }} → {{ connection.to }}
              </li>
            </ul>
          </div>
        </div>

        <CandidateCompositionPreview
          :key="result.requestId"
          ref="previewHost"
          :state="result.previewState"
          :identity="{ id: `candidate-${result.requestId}`, name: result.summary.name }"
        />

        <p class="muted handoff-note" data-testid="candidate-handoff-note">
          确认创建会按当前可持久化对象状态重建正式 Runtime（非无缝接管候选运行时）；瞬时事件队列与定时器剩余时间不保证迁移。取消将销毁候选 Session，不写入工作台。
        </p>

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
          <ul class="notes" data-testid="composition-unsupported">
            <li v-for="item in result.unsupported" :key="item">{{ item }}</li>
          </ul>
        </div>

        <p v-if="confirmError" class="confirm-error" role="alert" data-testid="composition-confirm-error">
          {{ confirmError }}
        </p>

        <CompositionDiagnosticsPanel :diagnostics="result.diagnostics" />

        <div class="actions">
          <button
            type="button"
            class="primary"
            data-testid="confirm-composition"
            @click="confirm"
          >
            确认创建并打开
          </button>
          <button type="button" @click="editRequest">修改需求</button>
          <button type="button" data-testid="cancel-composition-preview" @click="requestClose">
            取消
          </button>
        </div>
      </template>

      <template v-else-if="result.status === 'unsupported'">
        <p class="kicker">暂不支持</p>
        <p class="message" data-testid="composition-unsupported-reason">{{ result.reason }}</p>
        <ul v-if="result.suggestions.length" class="notes">
          <li v-for="item in result.suggestions" :key="item">{{ item }}</li>
        </ul>
        <CompositionDiagnosticsPanel :diagnostics="result.diagnostics" />
        <div class="actions">
          <button type="button" @click="editRequest">修改需求</button>
          <button type="button" @click="requestClose">关闭</button>
        </div>
      </template>

      <template v-else-if="result.status === 'clarification'">
        <p class="kicker">需要澄清</p>
        <p class="message" data-testid="composition-clarification">{{ result.question }}</p>
        <CompositionDiagnosticsPanel :diagnostics="result.diagnostics" />
        <div class="actions">
          <button type="button" @click="editRequest">修改需求</button>
          <button type="button" @click="requestClose">关闭</button>
        </div>
      </template>

      <template v-else-if="result.status === 'failed'">
        <p class="kicker">生成失败</p>
        <p class="message" data-testid="composition-failed">{{ result.error }}</p>
        <details v-if="result.issues.length" class="diag-issues">
          <summary>校验问题</summary>
          <ul class="notes">
            <li v-for="issue in result.issues" :key="issue.path + issue.message">
              <span class="mono">{{ issue.path || "(root)" }}</span>: {{ issue.message }}
            </li>
          </ul>
        </details>
        <CompositionDiagnosticsPanel :diagnostics="result.diagnostics" />
        <div class="actions">
          <button type="button" @click="editRequest">重试</button>
          <button type="button" @click="requestClose">关闭</button>
        </div>
      </template>

      <template v-else>
        <p class="kicker">已取消</p>
        <CompositionDiagnosticsPanel :diagnostics="result.diagnostics" />
        <div class="actions">
          <button type="button" @click="editRequest">重新生成</button>
          <button type="button" @click="requestClose">关闭</button>
        </div>
      </template>
    </section>
  </ModalShell>
</template>

<style scoped>
.provider {
  margin: 0 0 0.75rem;
  color: var(--muted, #64748b);
  font-size: 0.9rem;
}
.link {
  margin-left: 0.5rem;
  border: 0;
  background: none;
  color: var(--accent, #2563eb);
  cursor: pointer;
  text-decoration: underline;
}
.field {
  display: grid;
  gap: 0.35rem;
  margin-bottom: 0.75rem;
}
.field textarea {
  width: 100%;
  resize: vertical;
  font: inherit;
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.75rem;
}
.chip {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  border-radius: 999px;
  padding: 0.25rem 0.7rem;
  cursor: pointer;
  font-size: 0.85rem;
}
.stage {
  color: #0369a1;
  font-size: 0.9rem;
}
.provider-hint {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  color: #94a3b8;
}
.diag-issues {
  margin: 0.5rem 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.85rem;
}
.actions button {
  border: 1px solid #cbd5e1;
  background: #fff;
  border-radius: 8px;
  padding: 0.45rem 0.85rem;
  cursor: pointer;
}
.actions .primary {
  background: #0f172a;
  color: #fff;
  border-color: #0f172a;
}
.preview-head h3 {
  margin: 0.15rem 0;
}
.kicker {
  margin: 0;
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #64748b;
}
.muted,
.meta {
  color: #64748b;
  font-size: 0.92rem;
}
.handoff-note {
  margin: 0.35rem 0 0.75rem;
  line-height: 1.45;
}
.confirm-error {
  color: #b91c1c;
  margin: 0.5rem 0;
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
  margin: 0.75rem 0;
}
@media (max-width: 720px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
.kv,
.notes,
.tags {
  margin: 0;
  padding-left: 1.1rem;
}
.kv li {
  display: block;
  margin-bottom: 0.55rem;
}
.object-row {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}
.reuse-note {
  margin: 0.35rem 0 0;
  padding: 0.45rem 0.55rem;
  border-radius: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  font-size: 0.78rem;
  line-height: 1.35;
  white-space: pre-wrap;
  color: #334155;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.85em;
}
.warn {
  color: #9a3412;
}
.message {
  font-size: 1rem;
}
</style>
