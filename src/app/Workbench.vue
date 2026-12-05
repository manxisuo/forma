<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { createObjectFromDefinition } from "@/core/declarative/factory"
import type { DeclarativeState } from "@/core/declarative/types"
import { EXPERIMENTS } from "@/core/object/registry"
import { getObjectType } from "@/core/object/type-registry"
import type { ExperimentId } from "@/core/object/types"
import TriangleExperiment from "@/experiments/triangle/TriangleExperiment.vue"
import SpringExperiment from "@/experiments/spring/SpringExperiment.vue"
import TcpExperiment from "@/experiments/tcp/TcpExperiment.vue"
import type { SpringState } from "@/experiments/spring/model"
import type { TcpRuntimeState } from "@/experiments/tcp/model"
import type { TriangleState } from "@/experiments/triangle/model"
import { CompositeRuntime } from "@/core/composition/runtime"
import type { CompositeInstanceState, CompositeObjectDefinition } from "@/core/composition/types"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { SPRING_DISPLAY_COMPOSITION } from "@/fixtures/composition/spring-display"
import { TEMPERATURE_CONTROL_COMPOSITION } from "@/fixtures/composition/temperature-control"
import { TRAFFIC_VEHICLE_COMPOSITION } from "@/fixtures/composition/traffic-vehicle"
import { VEHICLE_PEDESTRIAN_COMPOSITION } from "@/fixtures/composition/vehicle-pedestrian"
import CompositionView from "./CompositionView.vue"
import CreateCompositionPanel from "./CreateCompositionPanel.vue"
import CreateObjectPanel from "./CreateObjectPanel.vue"
import DeclarativeObjectView from "./DeclarativeObjectView.vue"
import EvolveObjectPanel from "./EvolveObjectPanel.vue"
import LlmSettingsPanel from "./LlmSettingsPanel.vue"
import { useLlmConfig } from "./llm-config"
import ObjectHistoryList from "./ObjectHistoryList.vue"
import { useObjectStore } from "./object-store"

const COMPOSITION_STORAGE_KEY = "forma.composition.active.v1"

const activeId = ref<ExperimentId>("triangle")
const active = computed(
  () => EXPERIMENTS.find((item) => item.id === activeId.value) ?? EXPERIMENTS[0],
)

const store = useObjectStore()
const llm = useLlmConfig()
const showCreate = ref(false)
const showCreateComposition = ref(false)
const showSettings = ref(false)
const showEvolve = ref(false)
const showHistory = ref(false)
const libraryNote = ref("")
const importInput = ref<HTMLInputElement | null>(null)
const activeComposition = ref<{
  id: string
  name: string
  state: CompositeInstanceState
} | null>(null)

const activeObject = computed(() => store.active.value)
const activeObjectDef = computed(() =>
  activeObject.value ? getObjectType(activeObject.value.objectType) : undefined,
)
const seeded = computed(() => {
  const instance = activeObject.value
  if (!instance) return undefined
  return {
    state: instance.state,
    identity: { id: instance.id, name: instance.name, summary: instance.summary },
  }
})

const providerBadge = computed(() =>
  llm.settings.provider === "mock" ? "Mock" : llm.settings.model,
)

function selectDemo(id: ExperimentId) {
  store.select(null)
  activeComposition.value = null
  activeId.value = id
}

let compositionPersistTimer: ReturnType<typeof setTimeout> | undefined
let compositionPersistFirstAt = 0
const COMPOSITION_PERSIST_DEBOUNCE_MS = 400
const COMPOSITION_PERSIST_MAX_WAIT_MS = 2000

function writeCompositionPersist() {
  compositionPersistFirstAt = 0
  if (!activeComposition.value) {
    localStorage.removeItem(COMPOSITION_STORAGE_KEY)
    return
  }
  localStorage.setItem(COMPOSITION_STORAGE_KEY, JSON.stringify(activeComposition.value))
}

/** Debounced persist with maxWait so continuous ticks cannot starve the write forever. */
function persistComposition() {
  const now = Date.now()
  if (!compositionPersistFirstAt) compositionPersistFirstAt = now
  const waited = now - compositionPersistFirstAt
  const delay =
    waited >= COMPOSITION_PERSIST_MAX_WAIT_MS
      ? 0
      : Math.min(COMPOSITION_PERSIST_DEBOUNCE_MS, COMPOSITION_PERSIST_MAX_WAIT_MS - waited)

  if (compositionPersistTimer) clearTimeout(compositionPersistTimer)
  compositionPersistTimer = setTimeout(() => {
    compositionPersistTimer = undefined
    writeCompositionPersist()
  }, delay)
}

function flushCompositionPersist() {
  if (compositionPersistTimer) {
    clearTimeout(compositionPersistTimer)
    compositionPersistTimer = undefined
  }
  writeCompositionPersist()
}

function onCreated(id: string) {
  showCreate.value = false
  store.select(id)
  libraryNote.value = ""
}

/** Phase 2.5 verification path: build a declarative object from the fixture, no LLM involved. */
function loadTrafficLightSample() {
  activeComposition.value = null
  const result = createObjectFromDefinition(TRAFFIC_LIGHT_DEFINITION)
  if (!result.ok) {
    libraryNote.value = `示例加载失败：${result.message}`
    return
  }
  store.addFromDeclarative(result, "demo")
  libraryNote.value = ""
}

/** Phase 3-A Composition fixtures: control / data / event — no LLM. */
function loadCompositionSample(definition: CompositeObjectDefinition, note: string) {
  store.select(null)
  const created = CompositeRuntime.create(definition)
  if (!created.ok) {
    libraryNote.value = `组合示例加载失败：${created.message}`
    return
  }
  const snapshot = JSON.parse(
    JSON.stringify(created.runtime.getSnapshot()),
  ) as CompositeInstanceState
  activeComposition.value = {
    id: created.runtime.id,
    name: created.runtime.name,
    state: snapshot,
  }
  created.runtime.dispose()
  persistComposition()
  libraryNote.value = note
}

function loadVehiclePedestrianSample() {
  loadCompositionSample(
    VEHICLE_PEDESTRIAN_COMPOSITION,
    "已加载组合示例：车灯控制行人灯（Control Binding）。",
  )
}

function loadSpringDisplaySample() {
  loadCompositionSample(
    SPRING_DISPLAY_COMPOSITION,
    "已加载组合示例：振子 → 数值显示（Data Binding）。",
  )
}

function loadTrafficVehicleSample() {
  loadCompositionSample(
    TRAFFIC_VEHICLE_COMPOSITION,
    "已加载组合示例：信号灯 → 车辆（Event Binding）。",
  )
}

function loadTemperatureControlSample() {
  loadCompositionSample(
    TEMPERATURE_CONTROL_COMPOSITION,
    "已加载组合示例：温度传感器 → 温控器 → 风扇（Data + Control）。",
  )
}

function onCompositionCreated(payload: {
  definition: CompositeObjectDefinition
  state: CompositeInstanceState
}) {
  showCreateComposition.value = false
  store.select(null)
  activeComposition.value = {
    id: payload.state.compositionId,
    name: payload.definition.metadata.name,
    state: payload.state,
  }
  persistComposition()
  libraryNote.value = `已创建组合系统「${payload.definition.metadata.name}」。`
}

function onCompositionChange(state: CompositeInstanceState) {
  if (!activeComposition.value) return
  activeComposition.value = { ...activeComposition.value, state }
  persistComposition()
}

function closeComposition() {
  activeComposition.value = null
  flushCompositionPersist()
}

function openSettingsFromCreate() {
  showSettings.value = true
}

const objectHistory = computed(() =>
  activeObject.value ? store.historyOf(activeObject.value.id) : undefined,
)

function onEvolved(revision: number) {
  showEvolve.value = false
  libraryNote.value = `已应用修改，当前为 revision ${revision}。可用「撤销」恢复。`
}

function stepHistory(move: "undo" | "redo") {
  const id = store.activeId.value
  if (!id) return
  const result = move === "undo" ? store.undo(id) : store.redo(id)
  libraryNote.value = result.ok
    ? `${move === "undo" ? "已撤销" : "已重做"}，当前为 revision ${result.revision}。`
    : `${move === "undo" ? "撤销" : "重做"}失败：${result.message}`
}

function renameActive(event: Event) {
  const input = event.target as HTMLInputElement
  const id = store.activeId.value
  if (id && !store.rename(id, input.value)) input.value = activeObject.value?.name ?? ""
}

function removeActive() {
  const instance = activeObject.value
  if (instance && window.confirm(`删除对象「${instance.name}」？此操作不可撤销。`)) {
    store.remove(instance.id)
  }
}

function exportLibrary() {
  const blob = new Blob([store.exportJson()], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = "forma-objects.json"
  link.click()
  URL.revokeObjectURL(url)
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ""
  if (!file) return
  const report = store.importJson(await file.text())
  const skipped = report.skipped.length
  libraryNote.value = `已导入 ${report.imported.length} 个对象${skipped ? `，跳过 ${skipped} 个（${report.skipped[0].message}）` : ""}`
}

function flush() {
  store.flush()
}

onMounted(() => {
  window.addEventListener("pagehide", flushCompositionOnPageHide)
  try {
    const raw = localStorage.getItem(COMPOSITION_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as {
        id: string
        name: string
        state: CompositeInstanceState
      }
      const restored = CompositeRuntime.restore(parsed.state, { id: parsed.id, name: parsed.name })
      if (restored.ok) {
        activeComposition.value = {
          id: restored.runtime.id,
          name: restored.runtime.name,
          state: restored.runtime.getSnapshot(),
        }
        restored.runtime.dispose()
      }
    }
  } catch {
    localStorage.removeItem(COMPOSITION_STORAGE_KEY)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener("pagehide", flushCompositionOnPageHide)
  store.flush()
  flushCompositionPersist()
})

function flushCompositionOnPageHide() {
  flush()
  flushCompositionPersist()
}

watch([activeId, () => store.activeId.value], () => {
  window.scrollTo({ top: 0, behavior: "smooth" })
})

watch(
  () => store.activeId.value,
  (id) => {
    if (id) activeComposition.value = null
  },
)
</script>

<template>
  <div class="workbench">
    <header class="top">
      <div class="brand">
        <p class="eyebrow">Phase 4 · LLM Composition</p>
        <h1>Forma</h1>
        <p class="tagline">生成式交互对象实验工作台</p>
      </div>

      <div class="head-right">
        <div class="head-actions">
          <button
            type="button"
            class="primary"
            data-testid="open-create"
            @click="showCreate = true"
          >
            创建对象
          </button>
          <button
            type="button"
            class="primary"
            data-testid="open-create-composition"
            @click="showCreateComposition = true"
          >
            AI 创建系统
          </button>
          <button type="button" data-testid="load-traffic-light" @click="loadTrafficLightSample">
            加载示例：交通信号灯
          </button>
          <button
            type="button"
            data-testid="load-temperature-control"
            @click="loadTemperatureControlSample"
          >
            组合：温控系统
          </button>
          <button
            type="button"
            data-testid="load-vehicle-pedestrian"
            @click="loadVehiclePedestrianSample"
          >
            组合：车灯+行人灯
          </button>
          <button type="button" data-testid="load-spring-display" @click="loadSpringDisplaySample">
            组合：振子+显示
          </button>
          <button
            type="button"
            data-testid="load-traffic-vehicle"
            @click="loadTrafficVehicleSample"
          >
            组合：信号灯+车辆
          </button>
          <button type="button" data-testid="open-settings" @click="showSettings = true">
            模型设置
          </button>
          <span class="badge mono" data-testid="provider-badge" :title="'当前模型提供方'">
            {{ providerBadge }}
          </span>
        </div>

        <nav class="tabs" aria-label="实验选择">
          <button
            v-for="item in EXPERIMENTS"
            :key="item.id"
            type="button"
            :class="{ active: !activeObject && item.id === activeId }"
            :data-testid="`tab-${item.id}`"
            @click="selectDemo(item.id)"
          >
            <span class="kind">{{ item.kind }}</span>
            <strong>{{ item.title }}</strong>
          </button>
        </nav>
      </div>
    </header>

    <section
      v-if="store.instances.value.length || libraryNote"
      class="library"
      aria-label="我的对象"
      data-testid="object-library"
    >
      <div class="library-head">
        <h2>我的对象</h2>
        <div class="library-actions">
          <button type="button" class="ghost" @click="exportLibrary">导出</button>
          <button type="button" class="ghost" @click="importInput?.click()">导入</button>
          <input
            ref="importInput"
            type="file"
            accept="application/json,.json"
            hidden
            @change="onImportFile"
          />
        </div>
      </div>
      <p v-if="libraryNote" class="note" role="status" data-testid="library-note">
        {{ libraryNote }}
      </p>
      <p v-if="store.loadErrors.value.length" class="note warn">
        {{ store.loadErrors.value.length }} 个已保存对象无法恢复，已跳过。
      </p>
      <ul class="library-list">
        <li v-for="item in store.instances.value" :key="item.id">
          <button
            type="button"
            :class="{ active: item.id === store.activeId.value }"
            data-testid="library-item"
            @click="store.select(item.id)"
          >
            <span class="kind">{{ item.objectType }}</span>
            <strong>{{ item.name }}</strong>
          </button>
        </li>
      </ul>
    </section>

    <template v-if="activeComposition">
      <div class="object-bar" data-testid="composition-bar">
        <p class="blurb">
          {{ activeComposition.name }}
          <span class="mono id">{{ activeComposition.id }}</span>
        </p>
        <div class="object-actions">
          <button
            type="button"
            class="ghost danger"
            data-testid="close-composition"
            @click="closeComposition"
          >
            关闭组合
          </button>
        </div>
      </div>
      <main data-testid="composition-main">
        <CompositionView
          :key="activeComposition.id"
          :seeded="{
            state: activeComposition.state,
            identity: { id: activeComposition.id, name: activeComposition.name },
          }"
          @change="onCompositionChange"
        />
      </main>
    </template>

    <template v-else-if="activeObject && seeded">
      <div class="object-bar" data-testid="object-bar">
        <p class="blurb">
          {{ activeObjectDef?.description ?? activeObject.summary }}
          <span class="mono id">{{ activeObject.id }}</span>
        </p>
        <div class="object-actions">
          <span
            class="badge mono"
            data-testid="revision-badge"
            title="对象版本（每次修改 / 撤销 / 重做 +1）"
          >
            r{{ activeObject.revision }}
          </span>
          <button
            type="button"
            class="primary-sm"
            data-testid="open-evolve"
            @click="showEvolve = true"
          >
            修改对象
          </button>
          <button
            type="button"
            class="ghost"
            data-testid="undo-object"
            :disabled="!objectHistory?.canUndo"
            @click="stepHistory('undo')"
          >
            撤销
          </button>
          <button
            type="button"
            class="ghost"
            data-testid="redo-object"
            :disabled="!objectHistory?.canRedo"
            @click="stepHistory('redo')"
          >
            重做
          </button>
          <button
            type="button"
            class="ghost"
            data-testid="toggle-history"
            :aria-expanded="showHistory"
            @click="showHistory = !showHistory"
          >
            历史
          </button>
          <input
            :key="activeObject.id + activeObject.name"
            type="text"
            class="rename"
            aria-label="对象名称"
            data-testid="rename-input"
            :value="activeObject.name"
            @change="renameActive"
          />
          <button
            type="button"
            class="ghost danger"
            data-testid="delete-object"
            @click="removeActive"
          >
            删除
          </button>
        </div>
      </div>

      <section v-if="showHistory && objectHistory" class="history-panel" aria-label="版本历史">
        <ObjectHistoryList :history="objectHistory" />
      </section>

      <main data-testid="object-view">
        <SpringExperiment
          v-if="activeObject.objectType === 'spring-oscillator'"
          :key="`${activeObject.id}:${activeObject.revision}`"
          :seeded="{ ...seeded, state: seeded.state as SpringState }"
          @change="store.updateState(activeObject.id, $event)"
        />
        <TriangleExperiment
          v-else-if="activeObject.objectType === 'triangle'"
          :key="`${activeObject.id}:${activeObject.revision}`"
          :seeded="{ ...seeded, state: seeded.state as TriangleState }"
          @change="store.updateState(activeObject.id, $event)"
        />
        <DeclarativeObjectView
          v-else-if="activeObject.objectType === 'declarative'"
          :key="`${activeObject.id}:${activeObject.revision}`"
          :seeded="{ ...seeded, state: seeded.state as DeclarativeState }"
          @change="store.updateState(activeObject.id, $event)"
        />
        <TcpExperiment
          v-else
          :key="`${activeObject.id}:${activeObject.revision}`"
          :seeded="{ ...seeded, state: seeded.state as TcpRuntimeState }"
          @change="store.updateState(activeObject.id, $event)"
        />
      </main>
    </template>

    <template v-else>
      <p class="blurb">{{ active.blurb }}</p>

      <main>
        <TriangleExperiment v-if="activeId === 'triangle'" />
        <SpringExperiment v-else-if="activeId === 'spring'" />
        <TcpExperiment v-else />
      </main>
    </template>

    <CreateObjectPanel
      v-if="showCreate"
      @close="showCreate = false"
      @created="onCreated"
      @open-settings="openSettingsFromCreate"
    />
    <CreateCompositionPanel
      v-if="showCreateComposition"
      @close="showCreateComposition = false"
      @created="onCompositionCreated"
      @open-settings="openSettingsFromCreate"
    />
    <EvolveObjectPanel
      v-if="showEvolve && activeObject"
      :key="activeObject.id"
      :object-id="activeObject.id"
      @close="showEvolve = false"
      @applied="onEvolved"
      @open-settings="openSettingsFromCreate"
    />
    <LlmSettingsPanel v-if="showSettings" @close="showSettings = false" />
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

.head-right {
  display: grid;
  gap: 0.7rem;
}

.head-actions {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
}

.head-actions button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.6rem 1.1rem;
}

.head-actions button.primary {
  background: var(--accent);
  border-color: transparent;
  color: #f7fff9;
}

.badge {
  font-size: 0.78rem;
  color: var(--ink-soft);
  border: 1px dashed var(--line);
  border-radius: 999px;
  padding: 0.25rem 0.65rem;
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

.kind {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  opacity: 0.7;
  text-transform: uppercase;
}

.tabs strong {
  font-size: 0.98rem;
  font-weight: 560;
}

.library {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  padding: 0.85rem 1rem 1rem;
  display: grid;
  gap: 0.6rem;
}

.library-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.library-head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 560;
}

.library-actions {
  display: flex;
  gap: 0.4rem;
}

.ghost {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-soft);
  border-radius: 999px;
  padding: 0.3rem 0.85rem;
  font-size: 0.86rem;
}

.ghost.danger:hover {
  color: var(--danger);
  border-color: var(--danger);
}

.note {
  margin: 0;
  font-size: 0.86rem;
  color: var(--ink-soft);
}

.note.warn {
  color: var(--warn);
}

.library-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.library-list button {
  text-align: left;
  border: 1px solid var(--line);
  background: rgba(255, 252, 246, 0.72);
  border-radius: 14px;
  padding: 0.55rem 0.85rem;
  display: grid;
  gap: 0.15rem;
}

.library-list button.active {
  background: #12241d;
  border-color: transparent;
  color: #f4fff8;
}

.object-bar {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: center;
  flex-wrap: wrap;
}

.object-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.primary-sm {
  border: 1px solid transparent;
  background: var(--accent);
  color: #f7fff9;
  border-radius: 999px;
  padding: 0.35rem 0.95rem;
  font-size: 0.88rem;
}

.history-panel {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  padding: 0.8rem 1rem;
}

.rename {
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.4rem 0.7rem;
  background: #fffefb;
  color: var(--ink);
  min-width: 12rem;
}

.id {
  margin-left: 0.5rem;
  font-size: 0.78rem;
  opacity: 0.7;
}

main {
  min-height: 560px;
}

@media (max-width: 900px) {
  .top,
  .tabs {
    grid-template-columns: 1fr;
  }

  .head-actions {
    justify-content: flex-start;
  }
}
</style>
