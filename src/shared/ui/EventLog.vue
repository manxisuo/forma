<script setup lang="ts">
import type { LogEntry } from "@/core/object/types"

defineProps<{
  entries: LogEntry[]
  emptyText?: string
}>()
</script>

<template>
  <div class="log">
    <p v-if="!entries.length" class="empty">{{ emptyText ?? "暂无事件" }}</p>
    <article
      v-for="entry in entries"
      :key="entry.id"
      class="item"
      :data-tone="entry.tone ?? 'info'"
    >
      <strong>{{ entry.title }}</strong>
      <p>{{ entry.detail }}</p>
    </article>
  </div>
</template>

<style scoped>
.log {
  display: grid;
  gap: 0.55rem;
  max-height: 240px;
  overflow: auto;
  padding-right: 0.2rem;
}

.empty {
  margin: 0;
  color: var(--ink-soft);
}

.item {
  border-left: 3px solid var(--line);
  padding: 0.45rem 0.7rem;
  background: rgba(255, 255, 255, 0.45);
  border-radius: 0 12px 12px 0;
  animation: in 220ms ease;
}

.item[data-tone="ok"] {
  border-left-color: var(--ok);
}

.item[data-tone="reject"] {
  border-left-color: var(--danger);
}

.item strong {
  display: block;
  font-size: 0.92rem;
}

.item p {
  margin: 0.2rem 0 0;
  color: var(--ink-soft);
  font-size: 0.85rem;
}

@keyframes in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
