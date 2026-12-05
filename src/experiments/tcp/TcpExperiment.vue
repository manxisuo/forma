<script setup lang="ts">
import { computed, ref } from "vue"
import PanelSection from "@/shared/ui/PanelSection.vue"
import PropertyList from "@/shared/ui/PropertyList.vue"
import EventLog from "@/shared/ui/EventLog.vue"
import {
  applyTcpEvent,
  availableEvents,
  resetTcp,
  TCP_EVENT_LABELS,
  TCP_NODES,
  tcpPropertyRows,
  uniqueEdges,
  type TcpEvent,
  type TcpRuntimeState,
  type TcpStateName,
} from "./model"

const state = ref<TcpRuntimeState>(resetTcp())
const rows = computed(() => tcpPropertyRows(state.value))
const events = computed(() => availableEvents(state.value))
const edges = uniqueEdges()
const nodeMap = Object.fromEntries(TCP_NODES.map((n) => [n.id, n])) as Record<
  TcpStateName,
  (typeof TCP_NODES)[number]
>

function fire(event: TcpEvent) {
  state.value = applyTcpEvent(state.value, event).state
}

function reset() {
  state.value = resetTcp()
}

function clientHandshake() {
  fire("active_open")
  fire("recv_syn_ack")
}

function serverHandshake() {
  fire("passive_open")
  fire("recv_syn")
  fire("recv_ack")
}

function edgePath(from: TcpStateName, to: TcpStateName) {
  const a = nodeMap[from]
  const b = nodeMap[to]
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2 - 18
  return `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`
}

function isActiveEdge(from: TcpStateName, to: TcpStateName) {
  return state.value.history.some((h) => h.title === `${from} → ${to}`)
}
</script>

<template>
  <div class="layout">
    <aside class="side">
      <PanelSection title="对象说明" hint="离散状态机对象。转换由显式规则表决定。">
        <p class="copy">
          当前状态决定可用事件。非法事件会被拒绝并写入历史，不会靠动画假装完成转换。
        </p>
      </PanelSection>
      <PanelSection title="当前属性">
        <PropertyList :rows="rows" />
      </PanelSection>
      <PanelSection title="事件历史">
        <EventLog :entries="state.history" />
      </PanelSection>
    </aside>

    <section class="stage" aria-label="TCP 状态机可视化">
      <svg viewBox="0 0 600 620" class="canvas">
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#5c554a" />
          </marker>
        </defs>

        <path
          v-for="edge in edges"
          :key="`${edge.from}-${edge.to}`"
          :d="edgePath(edge.from, edge.to)"
          class="edge"
          :class="{ hot: isActiveEdge(edge.from, edge.to) }"
          marker-end="url(#arrow)"
        />

        <g v-for="node in TCP_NODES" :key="node.id" :transform="`translate(${node.x}, ${node.y})`">
          <circle r="34" class="node" :class="{ active: state.current === node.id }" />
          <text class="node-label">{{ node.id }}</text>
        </g>
      </svg>
    </section>

    <aside class="side controls">
      <PanelSection title="触发事件" hint="只显示当前状态允许的事件。">
        <div class="actions">
          <button
            v-for="event in events"
            :key="event"
            type="button"
            class="primary"
            @click="fire(event)"
          >
            {{ TCP_EVENT_LABELS[event] }}
          </button>
          <button type="button" @click="reset">重置到 CLOSED</button>
        </div>
      </PanelSection>
      <PanelSection title="快捷路径">
        <div class="actions">
          <button type="button" @click="clientHandshake">客户端握手到 ESTABLISHED</button>
          <button type="button" @click="serverHandshake">服务端握手到 ESTABLISHED</button>
        </div>
      </PanelSection>
    </aside>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: minmax(220px, 300px) minmax(0, 1fr) minmax(220px, 280px);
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
  gap: 1.25rem;
}

.stage {
  padding: 0.85rem;
  min-height: 520px;
}

.canvas {
  width: 100%;
  height: 100%;
  min-height: 520px;
  border-radius: 18px;
  background: linear-gradient(180deg, #fffdf8, #f3eadc);
}

.edge {
  fill: none;
  stroke: rgba(92, 85, 74, 0.45);
  stroke-width: 1.6;
  transition: stroke 200ms ease;
}

.edge.hot {
  stroke: rgba(15, 110, 86, 0.8);
  stroke-width: 2.2;
}

.node {
  fill: #fffdf8;
  stroke: rgba(28, 25, 20, 0.35);
  stroke-width: 2;
  transition:
    fill 180ms ease,
    stroke 180ms ease,
    filter 180ms ease;
}

.node.active {
  fill: #0f6e56;
  stroke: #0b4f3e;
  filter: drop-shadow(0 10px 18px rgba(15, 110, 86, 0.28));
}

.node-label {
  fill: var(--ink);
  font-size: 10px;
  font-family: var(--font-mono);
  text-anchor: middle;
  dominant-baseline: middle;
  pointer-events: none;
}

.node.active + .node-label,
g:has(.node.active) .node-label {
  fill: #f7fff9;
}

.copy {
  margin: 0;
  color: var(--ink-soft);
  line-height: 1.55;
  font-size: 0.92rem;
}

.actions {
  display: grid;
  gap: 0.55rem;
}

button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.7rem 1rem;
  text-align: left;
  transition:
    transform 160ms ease,
    background 160ms ease;
}

button:hover {
  transform: translateY(-1px);
}

button.primary {
  background: var(--accent-soft);
  border-color: rgba(15, 110, 86, 0.25);
}

@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
