<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import { CompositeRuntime } from "@/core/composition/runtime"
import type { CompositeInstanceState } from "@/core/composition/types"
import type { ObjectPatch } from "@/core/object/descriptor"
import { SimulationClock } from "@/core/simulation/clock"
import DeclarativeScene from "@/shared/ui/DeclarativeScene.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"

const props = defineProps<{
  seeded: { state: CompositeInstanceState; identity: { id: string; name: string } }
}>()

const emit = defineEmits<{ change: [state: CompositeInstanceState] }>()

const runtime = shallowRef<CompositeRuntime | null>(null)
const selectedChildId = ref<string>(props.seeded.state.definition.children[0]?.childId ?? "vehicle")
const tick = ref(0)
const loadError = ref("")
let lastVersion = -1

// Avoid structuredClone on Vue proxies (DataCloneError).
function cloneState(state: CompositeInstanceState): CompositeInstanceState {
  return JSON.parse(JSON.stringify(state)) as CompositeInstanceState
}

let restored: ReturnType<typeof CompositeRuntime.restore>
try {
  restored = CompositeRuntime.restore(cloneState(props.seeded.state), props.seeded.identity)
} catch (error) {
  restored = { ok: false, message: error instanceof Error ? error.message : String(error) }
}
if (restored.ok) {
  runtime.value = restored.runtime
  lastVersion = restored.runtime.version
} else {
  loadError.value = restored.message
}

function publish() {
  const current = runtime.value
  if (!current || current.version === lastVersion) return
  lastVersion = current.version
  tick.value += 1
  emit("change", current.getSnapshot())
}

const clock = new SimulationClock(
  (dt) => {
    runtime.value?.tick(dt)
  },
  publish,
  { dt: 1 / 30 },
)

onMounted(() => clock.start())
onBeforeUnmount(() => {
  clock.stop()
  runtime.value?.dispose()
})

const selectedChild = computed(() =>
  selectedChildId.value ? runtime.value?.getChild(selectedChildId.value) : undefined,
)
const selectedDescriptor = computed(() => {
  void tick.value
  const child = selectedChild.value
  if (!child) return null
  return child.toDescriptor({ id: child.id, name: child.name })
})

const panels = computed(() => {
  void tick.value
  const current = runtime.value
  if (!current) return []
  return current.childIds().map((childId) => {
    const child = current.getChild(childId)
    const meta = current.definition.children.find((c) => c.childId === childId)
    return {
      childId,
      label: meta?.label ?? childId,
      state: child?.currentState ?? "—",
      running: child?.running ?? false,
      scene: child?.definition.presentation.scene,
      env: child?.getEnv() ?? {},
    }
  })
})

const log = computed(() => {
  void tick.value
  return runtime.value?.propagationLog().slice(0, 12) ?? []
})

const connections = computed(() => {
  void tick.value
  return runtime.value?.definition.connections ?? []
})

const compositionStats = computed(() => {
  void tick.value
  const current = runtime.value
  if (!current) return null
  return {
    children: current.childIds().length,
    connections: current.definition.connections.length,
    time: current.getSnapshot().time,
  }
})

const compositionRunning = computed(() => {
  void tick.value
  return runtime.value?.isRunning ?? false
})

function connectionTypeLabel(type: string): string {
  if (type === "data") return "Data"
  if (type === "event") return "Event"
  return "Control"
}

function bump() {
  tick.value += 1
  publish()
}

function toggleRun() {
  const current = runtime.value
  if (!current) return
  if (current.isRunning) current.pauseAll()
  else current.resumeAll()
  bump()
}

function resetAll() {
  runtime.value?.resetAll()
  bump()
}

function onChildEvent(childId: string, eventId: string) {
  runtime.value?.getChild(childId)?.dispatch(eventId)
  runtime.value?.notifyExternalChange()
  bump()
}

function onPatch(patch: ObjectPatch) {
  const child = selectedChild.value
  if (!child) return
  if (patch.op === "setProperty") {
    if (typeof patch.value === "number" || typeof patch.value === "string") {
      child.setParameter(patch.key, patch.value)
    } else if (typeof patch.value === "boolean" && patch.key === "running") {
      if (patch.value) child.resume()
      else child.pause()
    }
  } else if (patch.op === "invoke") {
    child.invoke(patch.behaviorId)
  }
  runtime.value?.notifyExternalChange()
  bump()
}
</script>

<template>
  <div class="composition" data-testid="composition-view">
    <p v-if="loadError" class="error" role="alert">{{ loadError }}</p>
    <template v-else>
      <header class="bar">
        <div>
          <p class="eyebrow">组合对象</p>
          <h2>{{ runtime?.name ?? "组合" }}</h2>
          <p class="muted">
            Data / Event / Control Binding ·
            <template v-if="compositionStats">
              {{ compositionStats.children }} 子对象 · {{ compositionStats.connections }} 连接 ·
              t={{ compositionStats.time.toFixed(1) }}s · v<span
                data-testid="composition-version"
                >{{ runtime?.version ?? 0 }}</span
              >
            </template>
          </p>
        </div>
        <div class="actions">
          <button type="button" class="primary" data-testid="composition-toggle" @click="toggleRun">
            {{ compositionRunning ? "暂停系统" : "运行系统" }}
          </button>
          <button type="button" data-testid="composition-reset" @click="resetAll">重置</button>
        </div>
      </header>

      <div class="body">
        <div class="stages">
          <article
            v-for="panel in panels"
            :key="panel.childId"
            class="stage"
            :class="{ selected: panel.childId === selectedChildId }"
            :data-testid="`composition-child-${panel.childId}`"
            @click="selectedChildId = panel.childId"
          >
            <header>
              <strong>{{ panel.label }}</strong>
              <span class="mono"
                >{{ panel.state }} · {{ panel.running ? "运行" : "暂停" }} ·
                {{ runtime?.getControlMode(panel.childId) ?? "autonomous" }}</span
              >
            </header>
            <div class="scene-wrap">
              <DeclarativeScene
                v-if="panel.scene"
                :scene="panel.scene"
                :env="panel.env"
                @event="onChildEvent(panel.childId, $event)"
              />
            </div>
          </article>
        </div>

        <aside class="side">
          <section>
            <h3>连接</h3>
            <ul class="conn" data-testid="composition-connections">
              <li v-for="conn in connections" :key="conn.id" class="mono">
                <span class="tag">{{ connectionTypeLabel(conn.type) }}</span>
                {{ conn.from.childId }}.{{ conn.from.portId }} → {{ conn.to.childId }}.{{
                  conn.to.portId
                }}
                <span v-if="conn.enabled === false" class="bad">disabled</span>
              </li>
              <li v-if="!connections.length" class="muted">无连接</li>
            </ul>
          </section>
          <section>
            <h3>选中子对象</h3>
            <ObjectInspector
              v-if="selectedDescriptor"
              :descriptor="selectedDescriptor"
              @patch="onPatch"
            />
            <p v-else class="muted">选择一个子对象</p>
          </section>
          <section>
            <h3>传播记录</h3>
            <ul class="log" data-testid="composition-log">
              <li v-for="entry in log" :key="entry.id" class="mono">
                t={{ entry.at.toFixed(1) }}s · {{ entry.type }} · {{ entry.from }} →
                {{ entry.action }}
                <span :class="entry.status === 'applied' || entry.ok ? 'ok' : 'bad'"
                  >[{{ entry.status }}] {{ entry.message }}</span
                >
              </li>
              <li v-if="!log.length" class="muted">尚无传播</li>
            </ul>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.composition {
  display: grid;
  gap: 0.85rem;
}

.bar {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: end;
  flex-wrap: wrap;
}

.bar h2 {
  margin: 0.1rem 0;
  font-family: var(--font-display);
  font-size: 1.6rem;
}

.eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-soft);
}

.muted {
  color: var(--ink-soft);
  margin: 0.2rem 0 0;
}

.error {
  color: var(--danger);
}

.actions {
  display: flex;
  gap: 0.5rem;
}

.actions button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  border-radius: 12px;
  padding: 0.55rem 0.9rem;
}

.actions .primary {
  background: #12241d;
  color: #f4fff8;
  border-color: transparent;
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.8fr);
  gap: 0.85rem;
}

.stages {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.stage {
  border: 1px solid var(--line);
  border-radius: 18px;
  background: rgba(255, 252, 246, 0.72);
  padding: 0.7rem;
  display: grid;
  gap: 0.5rem;
  cursor: pointer;
}

.stage.selected {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.stage header {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.scene-wrap {
  min-height: 280px;
  background: #0f1412;
  border-radius: 14px;
  overflow: hidden;
}

.side {
  display: grid;
  gap: 0.75rem;
  align-content: start;
}

.side section {
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--panel);
  padding: 0.75rem;
}

.side h3 {
  margin: 0 0 0.5rem;
  font-size: 0.95rem;
}

.conn,
.log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
  font-size: 0.78rem;
  max-height: 220px;
  overflow: auto;
}

.tag {
  display: inline-block;
  min-width: 3.4rem;
  margin-right: 0.35rem;
  color: var(--ink-soft);
}

.log .ok,
.conn .ok {
  color: var(--ok);
}
.log .bad,
.conn .bad {
  color: var(--danger);
}

@media (max-width: 980px) {
  .body,
  .stages {
    grid-template-columns: 1fr;
  }
}
</style>
