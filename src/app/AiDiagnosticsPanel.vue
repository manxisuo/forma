<script setup lang="ts">
import { computed } from "vue"
import { redactDiagnostics, type GenerationDiagnostics } from "@/ai/generation/diagnostics"

const props = defineProps<{ diagnostics: GenerationDiagnostics | null }>()

/** Always render a redacted copy, even if the producer forgot to. */
const safe = computed(() => (props.diagnostics ? redactDiagnostics(props.diagnostics) : null))

const text = computed(() => (safe.value ? JSON.stringify(safe.value, null, 2) : ""))
</script>

<template>
  <details class="diag" data-testid="ai-diagnostics">
    <summary>AI 诊断</summary>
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
          <dd class="mono">
            {{ safe.latencyMs ?? "—" }} ms · repair {{ safe.repairCount }}
            <template v-if="safe.usage?.totalTokens">
              · {{ safe.usage.totalTokens }} tokens</template
            >
          </dd>
        </div>
      </dl>
      <ul v-if="safe.errors.length || safe.validationIssues.length" class="issues">
        <li v-for="error in safe.errors" :key="error">{{ error }}</li>
        <li v-for="item in safe.validationIssues" :key="item.path + item.code + item.message">
          <span class="mono">{{ item.path || "(root)" }}</span> [{{ item.code }}] {{ item.message }}
        </li>
      </ul>
      <textarea readonly :value="text" rows="10" aria-label="诊断 JSON（已脱敏）" />
    </template>
  </details>
</template>

<style scoped>
.diag {
  border-top: 1px solid var(--line);
  padding-top: 0.75rem;
  font-size: 0.88rem;
  color: var(--ink-soft);
}

summary {
  cursor: pointer;
  font-weight: 560;
  color: var(--ink);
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
  color: var(--ink);
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}

.issues {
  margin: 0 0 0.6rem;
  padding-left: 1.1rem;
  color: var(--danger);
  display: grid;
  gap: 0.2rem;
}

textarea {
  width: 100%;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.6rem;
  background: #fffefb;
  color: var(--ink);
  resize: vertical;
}
</style>
