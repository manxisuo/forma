<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue"

defineProps<{ title: string; testid?: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()

function onKey(event: KeyboardEvent) {
  if (event.key === "Escape") emit("close")
}

onMounted(() => window.addEventListener("keydown", onKey))
onBeforeUnmount(() => window.removeEventListener("keydown", onKey))
</script>

<template>
  <div class="overlay" @mousedown.self="emit('close')">
    <section
      class="dialog"
      :class="{ wide }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :data-testid="testid"
    >
      <header>
        <h2>{{ title }}</h2>
        <button type="button" class="close" aria-label="关闭" @click="emit('close')">×</button>
      </header>
      <div class="content">
        <slot />
      </div>
    </section>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: start center;
  padding: 4vh 1rem 2rem;
  overflow-y: auto;
  background: rgba(28, 25, 20, 0.38);
}

.dialog {
  width: min(720px, 100%);
  background: var(--panel-strong);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 1.15rem 1.3rem 1.3rem;
  display: grid;
  gap: 1rem;
}

.dialog.wide {
  width: min(960px, 100%);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.3rem;
  font-weight: 560;
}

.close {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-soft);
  border-radius: 999px;
  width: 2rem;
  height: 2rem;
  line-height: 1;
  font-size: 1.2rem;
}

.content {
  display: grid;
  gap: 1rem;
}
</style>
