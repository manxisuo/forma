<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { EXPERIMENTS } from "@/core/object/registry"
import type { ExperimentId } from "@/core/object/types"
import TriangleExperiment from "@/experiments/triangle/TriangleExperiment.vue"
import SpringExperiment from "@/experiments/spring/SpringExperiment.vue"
import TcpExperiment from "@/experiments/tcp/TcpExperiment.vue"

const activeId = ref<ExperimentId>("triangle")
const active = computed(
  () => EXPERIMENTS.find((item) => item.id === activeId.value) ?? EXPERIMENTS[0],
)

watch(activeId, () => {
  window.scrollTo({ top: 0, behavior: "smooth" })
})
</script>

<template>
  <div class="workbench">
    <header class="top">
      <div class="brand">
        <p class="eyebrow">Phase 1.5 · Contract Hardening</p>
        <h1>Forma</h1>
        <p class="tagline">生成式交互对象实验工作台</p>
      </div>

      <nav class="tabs" aria-label="实验选择">
        <button
          v-for="item in EXPERIMENTS"
          :key="item.id"
          type="button"
          :class="{ active: item.id === activeId }"
          :data-testid="`tab-${item.id}`"
          @click="activeId = item.id"
        >
          <span class="kind">{{ item.kind }}</span>
          <strong>{{ item.title }}</strong>
        </button>
      </nav>
    </header>

    <p class="blurb">{{ active.blurb }}</p>

    <main>
      <TriangleExperiment v-if="activeId === 'triangle'" />
      <SpringExperiment v-else-if="activeId === 'spring'" />
      <TcpExperiment v-else />
    </main>
  </div>
</template>

<style scoped>
.workbench {
  width: min(1440px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.4rem 0 2.5rem;
  display: grid;
  gap: 1rem;
}

.top {
  display: grid;
  grid-template-columns: minmax(220px, 320px) 1fr;
  gap: 1rem;
  align-items: end;
}

.brand h1 {
  margin: 0.15rem 0;
  font-family: var(--font-display);
  font-size: clamp(2.4rem, 5vw, 3.6rem);
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 0.95;
}

.eyebrow,
.tagline,
.blurb {
  margin: 0;
  color: var(--ink-soft);
}

.eyebrow {
  font-size: 0.78rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.tagline {
  font-size: 1rem;
}

.blurb {
  max-width: 54rem;
  line-height: 1.5;
}

.tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

.tabs button {
  text-align: left;
  border: 1px solid var(--line);
  background: rgba(255, 252, 246, 0.72);
  border-radius: 18px;
  padding: 0.85rem 0.95rem;
  display: grid;
  gap: 0.25rem;
  transition:
    transform 180ms ease,
    border-color 180ms ease,
    background 180ms ease;
}

.tabs button:hover {
  transform: translateY(-2px);
}

.tabs button.active {
  background: #12241d;
  border-color: transparent;
  color: #f4fff8;
}

.tabs .kind {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  opacity: 0.7;
  text-transform: uppercase;
}

.tabs strong {
  font-size: 0.98rem;
  font-weight: 560;
}

main {
  min-height: 560px;
}

@media (max-width: 900px) {
  .top,
  .tabs {
    grid-template-columns: 1fr;
  }
}
</style>
