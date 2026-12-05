<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { cloneSeedState, type SeededObject } from "@/shared/lib/seeded"
import { restoreWithAdapter } from "@/core/object/adapter"
import type { ObjectPatch } from "@/core/object/descriptor"
import PanelSection from "@/shared/ui/PanelSection.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"
import DescriptorDock from "@/shared/ui/DescriptorDock.vue"
import EventLog from "@/shared/ui/EventLog.vue"
import { tcpAdapter } from "./adapter"
import { resetTcp, TCP_NODES, uniqueEdges, type TcpRuntimeState, type TcpStateName } from "./model"

const props = defineProps<{ seeded?: SeededObject<TcpRuntimeState> }>()
const emit = defineEmits<{ change: [state: TcpRuntimeState] }>()

const state = ref<TcpRuntimeState>(props.seeded ? cloneSeedState(props.seeded.state) : resetTcp())
const identity = computed(() => props.seeded?.identity)
const descriptor = computed(() => tcpAdapter.describe(state.value, identity.value))
watch(state, (next) => emit("change", next))
const edges = uniqueEdges()
const nodeMap = Object.fromEntries(TCP_NODES.map((n) => [n.id, n])) as Record<
  TcpStateName,
  (typeof TCP_NODES)[number]
>

function onPatch(patch: ObjectPatch) {
  state.value = tcpAdapter.applyPatch(state.value, patch).state
}

function restoreObject(input: unknown): { ok: boolean; message: string } {
  const result = restoreWithAdapter(tcpAdapter, input)
  if (!result.ok) return { ok: false, message: result.message }
  state.value = result.state
  return { ok: true, message: "已从描述恢复对象" }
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
      <ObjectInspector
        :descriptor="descriptor"
        hint="事件作为对象行为暴露；非法 patch 会被领域规则拒绝。"
        @patch="onPatch"
      />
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
      <DescriptorDock :descriptor="descriptor" :restore-object="restoreObject" />
      <PanelSection title="验证要点">
        <ul class="tips">
          <li>行为列表来自当前状态的合法事件。</li>
          <li>恢复描述后，状态机与历史应一致。</li>
          <li>对象规律在转换表里，不在 SVG 节点坐标里。</li>
        </ul>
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

.copy,
.tips {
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

@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
