<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { tryRestoreRuntime, type DeclarativeObjectRuntime } from "@/core/declarative/runtime"
import type { DeclarativeState } from "@/core/declarative/types"
import { SimulationClock } from "@/core/simulation/clock"
import { cloneSeedState } from "@/shared/lib/seeded"
import DeclarativeScene from "@/shared/ui/DeclarativeScene.vue"

/**
 * Isolated preview of a declarative state (before or after an evolution). It owns its own
 * runtime and clock, starts paused, and never writes anywhere: the live object and the
 * library are untouched by anything done here.
 */
const props = defineProps<{ state: DeclarativeState; label: string }>()

const revision = ref(0)
const error = ref("")
let runtime: DeclarativeObjectRuntime | null = null

const created = tryRestoreRuntime(cloneSeedState(props.state), { id: "preview", name: props.label })
if (created.ok) runtime = created.runtime
else error.value = created.message

const clock = new SimulationClock(
  (dt) => runtime?.tick(dt),
  () => {
    revision.value += 1
  },
  { dt: 1 / 30 },
)

onMounted(() => clock.start())
onBeforeUnmount(() => {
  clock.stop()
  runtime?.dispose()
})

const env = computed(() => {
  void revision.value
  return runtime ? runtime.getEnv() : {}
})
const scene = computed(() => runtime?.definition.presentation.scene ?? null)
const running = computed(() => {
  void revision.value
  return runtime?.running ?? false
})
const stateLabel = computed(() => {
  void revision.value
  return runtime?.stateLabel() ?? ""
})

function toggle() {
  if (!runtime) return
  runtime.dispatch(runtime.running ? "$pause" : "$resume")
  revision.value += 1
}

function reset() {
  runtime?.dispatch("$reset")
  revision.value += 1
}

function onEvent(eventId: string) {
  runtime?.dispatch(eventId)
  revision.value += 1
}
</script>

<template>
  <div class="stage" :data-testid="`preview-stage`">
    <p v-if="error" class="error" role="alert">无法预览：{{ error }}</p>
    <template v-else-if="scene">
      <div class="bar">
        <strong>{{ label }}</strong>
        <span class="mono state">{{ stateLabel }}</span>
        <button type="button" data-testid="preview-toggle" @click="toggle">
          {{ running ? "暂停预览" : "运行预览" }}
        </button>
        <button type="button" @click="reset">重置</button>
      </div>
      <div class="canvas">
        <DeclarativeScene :scene="scene" :env="env" @event="onEvent" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.stage {
  display: grid;
  gap: 0.5rem;
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 0.7rem;
  background: var(--panel);
}

.bar {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}

.state {
  font-size: 0.8rem;
  color: var(--ink-soft);
  margin-right: auto;
}

.bar button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  border-radius: 999px;
  padding: 0.25rem 0.8rem;
  font-size: 0.84rem;
}

.canvas {
  max-height: 320px;
  overflow: hidden;
}

.canvas :deep(.dscene-root) {
  min-height: 0;
  max-height: 300px;
}

.error {
  margin: 0;
  color: var(--warn);
}
</style>
