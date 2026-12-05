<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { declarativeAdapter } from "@/core/declarative/adapter"
import { tryRestoreRuntime, type DeclarativeObjectRuntime } from "@/core/declarative/runtime"
import type { DeclarativeState } from "@/core/declarative/types"
import { restoreWithAdapter } from "@/core/object/adapter"
import type { ObjectPatch } from "@/core/object/descriptor"
import { validatePatch } from "@/core/object/patch"
import { SimulationClock } from "@/core/simulation/clock"
import { cloneSeedState, type SeededObject } from "@/shared/lib/seeded"
import DeclarativeScene from "@/shared/ui/DeclarativeScene.vue"
import DescriptorDock from "@/shared/ui/DescriptorDock.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"
import PanelSection from "@/shared/ui/PanelSection.vue"

/**
 * Generic host for `objectType: "declarative"`: Inspector + DescriptorDock + shared scene,
 * driven by one DeclarativeObjectRuntime. Contains no definition-specific code.
 */
const props = defineProps<{ seeded: SeededObject<DeclarativeState> }>()
const emit = defineEmits<{ change: [state: DeclarativeState] }>()

const identity = props.seeded.identity
const revision = ref(0)
const loadError = ref("")
const note = ref("")

let runtime: DeclarativeObjectRuntime | null = null
let lastVersion = -1

function load(state: unknown, publish: boolean): { ok: boolean; message: string } {
  const result = tryRestoreRuntime(state, identity)
  if (!result.ok) return { ok: false, message: result.message }
  runtime?.dispose()
  runtime = result.runtime
  if (publish) {
    lastVersion = -1
    sync()
  } else {
    lastVersion = runtime.version
    revision.value += 1
  }
  return { ok: true, message: "已从描述恢复对象" }
}

const initial = load(cloneSeedState(props.seeded.state), false)
if (!initial.ok) loadError.value = initial.message

/** Publish runtime changes to the view and the object library (cheap when nothing changed). */
function sync(): void {
  if (!runtime || runtime.version === lastVersion) return
  lastVersion = runtime.version
  revision.value += 1
  emit("change", runtime.getSnapshot())
}

const clock = new SimulationClock(
  (dt) => {
    runtime?.tick(dt)
  },
  sync,
  { dt: 1 / 30 },
)

onMounted(() => clock.start())
onBeforeUnmount(() => {
  clock.stop()
  runtime?.dispose()
})

const descriptor = computed(() => {
  void revision.value
  return runtime ? runtime.toDescriptor(identity) : null
})
const env = computed(() => {
  void revision.value
  return runtime ? runtime.getEnv() : {}
})
const scene = computed(() => runtime?.definition.presentation.scene ?? null)
const history = computed(() => {
  void revision.value
  return runtime ? runtime.getSnapshot().history.slice(-8).reverse() : []
})
const lastError = computed(() => {
  void revision.value
  return runtime?.lastError ?? ""
})

function onPatch(patch: ObjectPatch) {
  if (!runtime || !descriptor.value) return
  const gate = validatePatch(descriptor.value, patch)
  if (!gate.ok) {
    note.value = gate.message
    return
  }
  const result =
    patch.op === "setProperty"
      ? runtime.setParameter(patch.key, patch.value)
      : runtime.invoke(patch.behaviorId)
  note.value = result.ok ? "" : result.message
  sync()
}

function onSceneEvent(eventId: string) {
  if (!runtime) return
  const result = runtime.dispatch(eventId)
  note.value = result.ok ? "" : result.message
  sync()
}

function restoreObject(input: unknown): { ok: boolean; message: string } {
  const restored = restoreWithAdapter(declarativeAdapter, input)
  if (!restored.ok) return { ok: false, message: restored.message }
  return load(restored.state, true)
}
</script>

<template>
  <p v-if="loadError" class="load-error" role="alert">无法加载该声明式对象：{{ loadError }}</p>
  <div v-else-if="descriptor && scene" class="layout" data-testid="declarative-view">
    <aside class="side">
      <PanelSection
        title="对象说明"
        hint="声明式对象：由通用解释器运行 JSON 定义，没有专属领域代码。"
      >
        <p class="copy">{{ descriptor.summary }}</p>
      </PanelSection>
      <ObjectInspector
        :descriptor="descriptor"
        hint="可写参数与行为共用同一 patch 通道；行为映射到定义里的事件。"
        @patch="onPatch"
      />
      <p v-if="note" class="note" role="status">{{ note }}</p>
      <p v-if="lastError" class="note warn" role="alert">运行错误：{{ lastError }}</p>
    </aside>

    <section class="stage" aria-label="声明式对象可视化">
      <DeclarativeScene :scene="scene" :env="env" @event="onSceneEvent" />
    </section>

    <aside class="side controls">
      <DescriptorDock :descriptor="descriptor" :restore-object="restoreObject" />
      <PanelSection title="最近转移">
        <ul v-if="history.length" class="tips">
          <li v-for="(entry, index) in history" :key="index">
            {{ entry.t.toFixed(1) }}s · {{ entry.from }} → {{ entry.to }}
          </li>
        </ul>
        <p v-else class="copy">暂无状态转移。</p>
      </PanelSection>
    </aside>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr) minmax(220px, 280px);
  gap: 1rem;
}

.side,
.stage {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  backdrop-filter: blur(10px);
}

.side {
  padding: 1.1rem 1.15rem 1.25rem;
  display: grid;
  align-content: start;
  gap: 1.4rem;
}

.stage {
  padding: 0.85rem;
  min-height: 420px;
}

.copy,
.tips,
.note {
  margin: 0;
  color: var(--ink-soft);
  line-height: 1.55;
  font-size: 0.92rem;
}

.tips {
  padding-left: 1.1rem;
  display: grid;
  gap: 0.35rem;
}

.note.warn,
.load-error {
  color: var(--warn);
}

@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
