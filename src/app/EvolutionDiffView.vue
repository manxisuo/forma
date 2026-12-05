<script setup lang="ts">
import type { DiffChangeKind, ObjectDiff } from "@/core/evolution/diff"

/** Structured diff: one block per section (参数 / 状态 / ...), "无变化" when a section is untouched. */
defineProps<{ diff: ObjectDiff }>()

const KIND_LABEL: Record<DiffChangeKind, string> = {
  added: "新增",
  removed: "删除",
  modified: "修改",
}
</script>

<template>
  <div class="diff" data-testid="evolution-diff">
    <p v-if="diff.changeCount === 0" class="none" data-testid="diff-empty">没有任何变化。</p>
    <section
      v-for="section in diff.sections"
      :key="section.id"
      class="section"
      :data-testid="`diff-section-${section.id}`"
    >
      <h4>
        {{ section.title }}
        <span class="count">{{ section.entries.length ? section.entries.length : "无变化" }}</span>
      </h4>
      <ul v-if="section.entries.length" class="entries">
        <li
          v-for="entry in section.entries"
          :key="entry.id + entry.kind"
          :class="entry.kind"
          data-testid="diff-entry"
        >
          <span class="badge">{{ KIND_LABEL[entry.kind] }}</span>
          <div class="body">
            <strong>{{ entry.label }}</strong>
            <span
              v-if="entry.before !== undefined && entry.after !== undefined"
              class="change mono"
            >
              {{ entry.before }} <span class="arrow">→</span> {{ entry.after }}
            </span>
            <span v-else-if="entry.after !== undefined" class="change mono">{{ entry.after }}</span>
            <span v-else-if="entry.before !== undefined" class="change mono">{{
              entry.before
            }}</span>
            <ul v-if="entry.details.length" class="details">
              <li v-for="line in entry.details" :key="line" class="mono">{{ line }}</li>
            </ul>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.diff {
  display: grid;
  gap: 0.7rem;
}

.none {
  margin: 0;
  color: var(--ink-soft);
}

h4 {
  margin: 0 0 0.3rem;
  font-size: 0.86rem;
  font-weight: 560;
  color: var(--ink-soft);
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
}

.count {
  font-size: 0.74rem;
  font-weight: 400;
  opacity: 0.75;
}

.entries,
.details {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.35rem;
}

.entries > li {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.45rem 0.65rem;
  background: #fffefb;
  font-size: 0.9rem;
}

.badge {
  flex: none;
  font-size: 0.72rem;
  border-radius: 999px;
  padding: 0.1rem 0.5rem;
  border: 1px solid currentColor;
}

.added .badge {
  color: var(--ok);
}

.removed .badge {
  color: var(--danger);
}

.modified .badge {
  color: var(--warn);
}

.body {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}

.change {
  font-size: 0.84rem;
  overflow-wrap: anywhere;
}

.arrow {
  color: var(--ink-soft);
}

.details {
  color: var(--ink-soft);
  font-size: 0.78rem;
  gap: 0.1rem;
}

.details li {
  overflow-wrap: anywhere;
}
</style>
