<script setup lang="ts">
import { computed } from "vue"
import {
  redactCompositionDiagnostics,
  type CompositionDiagnostics,
} from "@/ai/composition/diagnostics"

const props = defineProps<{ diagnostics: CompositionDiagnostics | null }>()

const safe = computed(() =>
  props.diagnostics ? redactCompositionDiagnostics(props.diagnostics) : null,
)

const text = computed(() => (safe.value ? JSON.stringify(safe.value, null, 2) : ""))

const usageLabel = computed(() => {
  const usage = safe.value?.usage
  if (!usage) return "—"
  const parts: string[] = []
  if (usage.promptTokens !== undefined) parts.push(`prompt ${usage.promptTokens}`)
  if (usage.completionTokens !== undefined) parts.push(`completion ${usage.completionTokens}`)
  if (usage.totalTokens !== undefined) parts.push(`total ${usage.totalTokens}`)
  return parts.length ? parts.join(" · ") : "—"
})
</script>

<template>
  <details class="diag" data-testid="composition-diagnostics">
    <summary>组合生成诊断</summary>
    <p v-if="!safe" class="empty">尚无生成记录。</p>
    <template v-else>
      <dl>
        <div>
          <dt>请求</dt>
          <dd class="mono">{{ safe.requestId }}</dd>
        </div>
        <div>
          <dt>提供方 / 模型</dt>
          <dd class="mono">{{ safe.provider }} / {{ safe.model ?? "—" }}</dd>
        </div>
        <div>
          <dt>阶段</dt>
          <dd class="mono">{{ safe.stages.join(" → ") }}</dd>
        </div>
        <div>
          <dt>耗时 / 修复</dt>
          <dd class="mono">{{ safe.latencyMs ?? "—" }} ms · repair {{ safe.repairCount }}</dd>
        </div>
        <div>
          <dt>Token（API）</dt>
          <dd class="mono">{{ usageLabel }}</dd>
        </div>
        <div v-if="safe.capabilityCatalog">
          <dt>Capability Catalog</dt>
          <dd class="mono">
            entries {{ safe.capabilityCatalog.entryCount }}
            · builtin {{ safe.capabilityCatalog.sources.builtin ?? 0 }}
            · library {{ safe.capabilityCatalog.sources.library ?? 0 }}
          </dd>
        </div>
        <div v-if="safe.retrievalTopIds?.length">
          <dt>检索 Top</dt>
          <dd class="mono">{{ safe.retrievalTopIds.join(", ") }}</dd>
        </div>
        <div v-if="safe.currentObject">
          <dt>当前对象</dt>
          <dd class="mono">
            {{ safe.currentObject.index + 1 }}/{{ safe.currentObject.total }}
            {{ safe.currentObject.name }} ({{ safe.currentObject.plannedId }} ·
            {{ safe.currentObject.source }})
          </dd>
        </div>
      </dl>

      <div v-if="safe.materializationLog.length" class="block">
        <h4>物化日志</h4>
        <ul>
          <li v-for="entry in safe.materializationLog" :key="entry.plannedId + String(entry.ok)">
            <span class="mono">{{ entry.ok ? "ok" : "fail" }}</span>
            {{ entry.name }} ({{ entry.plannedId }} · {{ entry.source }})
            <template v-if="entry.latencyMs !== undefined"> · {{ entry.latencyMs }} ms</template>
            <template v-if="entry.error"> — {{ entry.error }}</template>
          </li>
        </ul>
      </div>

      <div v-if="safe.repairLog.length" class="block">
        <h4>自动修复</h4>
        <ul>
          <li v-for="entry in safe.repairLog" :key="entry.attempt + entry.reason">
            #{{ entry.attempt }} @ {{ entry.stage }} — {{ entry.reason }}
          </li>
        </ul>
      </div>

      <ul v-if="safe.errors.length || safe.validationIssues.length" class="issues">
        <li v-for="error in safe.errors" :key="error">{{ error }}</li>
        <li v-for="item in safe.validationIssues" :key="item.path + item.code + item.message">
          <span class="mono">{{ item.path || "(root)" }}</span> [{{ item.code }}] {{ item.message }}
        </li>
      </ul>

      <textarea readonly :value="text" rows="10" aria-label="组合诊断 JSON（已脱敏）" />
    </template>
  </details>
</template>

<style scoped>
.diag {
  border-top: 1px solid #e2e8f0;
  padding-top: 0.75rem;
  margin-top: 0.75rem;
  font-size: 0.88rem;
  color: #64748b;
}
summary {
  cursor: pointer;
  font-weight: 560;
  color: #0f172a;
}
.empty {
  margin: 0.5rem 0 0;
}
dl {
  margin: 0.6rem 0;
  display: grid;
  gap: 0.3rem;
}
dl div {
  display: flex;
  gap: 0.75rem;
}
dt {
  min-width: 7.5rem;
}
dd {
  margin: 0;
  color: #0f172a;
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}
.block h4 {
  margin: 0.4rem 0;
  font-size: 0.85rem;
  color: #0f172a;
}
.block ul,
.issues {
  margin: 0 0 0.6rem;
  padding-left: 1.1rem;
  display: grid;
  gap: 0.2rem;
}
.issues {
  color: #b91c1c;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.85em;
}
textarea {
  width: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.76rem;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 0.6rem;
  background: #fffefb;
  color: #0f172a;
  resize: vertical;
}
</style>
