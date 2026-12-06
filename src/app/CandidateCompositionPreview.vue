<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import {
  CandidateRuntimeSession,
  type CandidateSessionStatus,
} from "@/ai/composition/candidate-session"
import type { CompositeInstanceState } from "@/core/composition/types"
import type { ObjectPatch } from "@/core/object/descriptor"
import DeclarativeScene from "@/shared/ui/DeclarativeScene.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"

const props = defineProps<{
  state: CompositeInstanceState
  identity: { id: string; name: string }
}>()

const session = shallowRef<CandidateRuntimeSession | null>(null)
const loadError = ref("")
const selectedChildId = ref(props.state.definition.children[0]?.childId ?? "")
const revision = ref(0)

const created = CandidateRuntimeSession.create(props.state, props.identity, {
  onRevision: (next) => {
    revision.value = next
  },
})
if (created.ok) {
  session.value = created.session
} else {
  loadError.value = created.message
}

onMounted(() => session.value?.startClock())
onBeforeUnmount(() => {
  session.value?.dispose()
  session.value = null
})

const runtime = computed(() => {
  void revision.value
  return session.value && !session.value.isDisposed ? session.value.getRuntime() : null
})

const status = computed<CandidateSessionStatus>(() => {
  void revision.value
  return session.value?.status ?? "disposed"
})

const compositionRunning = computed(() => {
  void revision.value
  return runtime.value?.isRunning ?? false
})

const panels = computed(() => {
  void revision.value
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
      controlMode: current.getControlMode(childId),
    }
  })
})

const connections = computed(() => {
  void revision.value
  return runtime.value?.definition.connections ?? []
})

const log = computed(() => {
  void revision.value
  return runtime.value?.propagationLog().slice(0, 12) ?? []
})

const selectedChild = computed(() =>
  selectedChildId.value ? runtime.value?.getChild(selectedChildId.value) : undefined,
)

const selectedDescriptor = computed(() => {
  void revision.value
  const child = selectedChild.value
  if (!child) return null
  return child.toDescriptor({ id: child.id, name: child.name })
})

const stats = computed(() => {
  void revision.value
  const current = runtime.value
  if (!current || !session.value || session.value.isDisposed) return null
  const snap = session.value.getSnapshot()
  return {
    children: current.childIds().length,
    connections: current.definition.connections.length,
    time: snap.time,
    version: current.version,
  }
})

function connectionTypeLabel(type: string): string {
  if (type === "data") return "Data"
  if (type === "event") return "Event"
  return "Control"
}

function resume() {
  session.value?.resume()
}

function pause() {
  session.value?.pause()
}

function reset() {
  session.value?.reset()
}

function onChildEvent(childId: string, eventId: string) {
  runtime.value?.getChild(childId)?.dispatch(eventId)
  session.value?.notifyExternalChange()
}

function onPatch(patch: ObjectPatch) {
  const child = selectedChild.value
  if (!child || !session.value) return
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
  session.value.notifyExternalChange()
}

function getSnapshot(): CompositeInstanceState | null {
  if (!session.value || session.value.isDisposed) return null
  return session.value.getSnapshot()
}

function isRunning(): boolean {
  return compositionRunning.value
}

function pauseForHandoff(): void {
  if (!session.value || session.value.isDisposed) return
  if (session.value.getRuntime().isRunning) session.value.pause()
}

defineExpose({ getSnapshot, isRunning, pauseForHandoff, status })
</script>

<template>
  <div class="candidate-preview" data-testid="candidate-composition-preview">
    <p v-if="loadError" class="error" role="alert">无法启动候选运行时：{{ loadError }}</p>
    <template v-else>
      <header class="bar">
        <div>
          <p class="eyebrow">运行预览</p>
          <p class="muted">
            真实 CompositeRuntime ·
            <template v-if="stats">
              {{ stats.children }} 子对象 · {{ stats.connections }} 连接 · t={{
                stats.time.toFixed(1)
              }}s · v{{ stats.version }} · {{ status }}
            </template>
          </p>
        </div>
        <div class="actions">
          <button
            v-if="!compositionRunning"
            type="button"
            class="primary"
            data-testid="candidate-resume"
            @click="resume"
          >
            运行
          </button>
          <button
            v-else
            type="button"
            class="primary"
            data-testid="candidate-pause"
            @click="pause"
          >
            暂停
          </button>
          <button type="button" data-testid="candidate-reset" @click="reset">重置</button>
        </div>
      </header>

      <div class="body">
        <div class="stages">
          <article
            v-for="panel in panels"
            :key="panel.childId"
            class="stage"
            :class="{ selected: panel.childId === selectedChildId }"
            :data-testid="`candidate-child-${panel.childId}`"
            @click="selectedChildId = panel.childId"
          >
            <header>
              <strong>{{ panel.label }}</strong>
              <span class="mono"
                >{{ panel.state }} · {{ panel.running ? "运行" : "暂停" }} ·
                {{ panel.controlMode }}</span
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
            <ul class="conn" data-testid="candidate-connections">
              <li v-for="conn in connections" :key="conn.id" class="mono">
                <span class="tag">{{ connectionTypeLabel(conn.type) }}</span>
                {{ conn.from.childId }}.{{ conn.from.portId }} → {{ conn.to.childId }}.{{
                  conn.to.portId
                }}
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
            <ul class="log" data-testid="candidate-propagation-log">
              <li v-for="entry in log" :key="entry.id" class="mono">
                t={{ entry.at.toFixed(1) }}s · {{ entry.type }} · {{ entry.from }} →
                {{ entry.action }}
                <span :class="entry.status === 'applied' || entry.ok ? 'ok' : 'bad'"
                  >[{{ entry.status }}]</span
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
.candidate-preview {
  display: grid;
  gap: 0.75rem;
  margin: 0.85rem 0;
  padding: 0.75rem;
  border: 1px solid var(--line, #cbd5e1);
  border-radius: 16px;
  background: rgba(255, 252, 246, 0.55);
}

.bar {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: end;
  flex-wrap: wrap;
}

.eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-soft, #64748b);
}

.muted {
  margin: 0.2rem 0 0;
  color: var(--ink-soft, #64748b);
  font-size: 0.88rem;
}

.error {
  color: var(--danger, #b91c1c);
}

.actions {
  display: flex;
  gap: 0.45rem;
}

.actions button {
  border: 1px solid var(--line, #cbd5e1);
  background: var(--panel-strong, #fff);
  border-radius: 10px;
  padding: 0.45rem 0.8rem;
  cursor: pointer;
}

.actions .primary {
  background: #12241d;
  color: #f4fff8;
  border-color: transparent;
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(240px, 0.75fr);
  gap: 0.75rem;
}

.stages {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.65rem;
}

.stage {
  border: 1px solid var(--line, #cbd5e1);
  border-radius: 14px;
  background: rgba(255, 252, 246, 0.8);
  padding: 0.55rem;
  display: grid;
  gap: 0.4rem;
  cursor: pointer;
}

.stage.selected {
  border-color: var(--accent, #16a34a);
  box-shadow: inset 0 0 0 1px var(--accent, #16a34a);
}

.stage header {
  display: flex;
  justify-content: space-between;
  gap: 0.4rem;
  font-size: 0.85rem;
}

.scene-wrap {
  min-height: 180px;
  background: #0f1412;
  border-radius: 12px;
  overflow: hidden;
}

.side {
  display: grid;
  gap: 0.65rem;
  align-content: start;
}

.side section {
  border: 1px solid var(--line, #cbd5e1);
  border-radius: 12px;
  background: var(--panel, #fff);
  padding: 0.65rem;
}

.side h3 {
  margin: 0 0 0.4rem;
  font-size: 0.9rem;
}

.conn,
.log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
  font-size: 0.75rem;
  max-height: 180px;
  overflow: auto;
}

.tag {
  display: inline-block;
  min-width: 3.2rem;
  margin-right: 0.3rem;
  color: var(--ink-soft, #64748b);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.ok {
  color: var(--ok, #15803d);
}
.bad {
  color: var(--danger, #b91c1c);
}

@media (max-width: 900px) {
  .body,
  .stages {
    grid-template-columns: 1fr;
  }
}
</style>
