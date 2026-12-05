<script setup lang="ts">
import type { HistoryView } from "./object-store"

defineProps<{ history: HistoryView }>()

const SOURCE_LABEL: Record<string, string> = {
  create: "创建",
  "llm-evolution": "修改",
  "manual-patch": "手动补丁",
  undo: "撤销",
  redo: "重做",
  import: "导入",
}

function time(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString()
}
</script>

<template>
  <ol class="history" data-testid="history-list">
    <li
      v-for="record in history.records"
      :key="record.revision"
      :class="{ current: record.revision === history.revision }"
      data-testid="history-item"
    >
      <span class="mono rev">r{{ record.revision }}</span>
      <span class="source">{{ SOURCE_LABEL[record.source] ?? record.source }}</span>
      <span class="summary">{{ record.summary }}</span>
      <span class="mono time">{{ time(record.createdAt) }}</span>
    </li>
  </ol>
</template>

<style scoped>
.history {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
  font-size: 0.88rem;
}

.history li {
  display: grid;
  grid-template-columns: 3rem 4.5rem 1fr auto;
  gap: 0.6rem;
  align-items: baseline;
  border-bottom: 1px dashed var(--line);
  padding-bottom: 0.25rem;
  color: var(--ink-soft);
}

.history li.current {
  color: var(--ink);
  font-weight: 560;
}

.time {
  font-size: 0.74rem;
  opacity: 0.7;
}
</style>
