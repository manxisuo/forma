<script setup lang="ts">
import type { PropertyRow } from "@/core/object/types"

defineProps<{
  rows: PropertyRow[]
}>()
</script>

<template>
  <dl class="props">
    <div v-for="row in rows" :key="row.label" class="row">
      <dt>{{ row.label }}</dt>
      <dd>
        <span class="mono">{{ row.value }}</span>
        <span v-if="row.unit" class="unit">{{ row.unit }}</span>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.props {
  display: grid;
  gap: 0.55rem;
  margin: 0;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--line);
}

dt {
  color: var(--ink-soft);
  font-size: 0.92rem;
}

dd {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  font-weight: 500;
}

.unit {
  color: var(--ink-soft);
  font-size: 0.78rem;
  font-weight: 400;
}
</style>
