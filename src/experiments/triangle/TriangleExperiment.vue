<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { cloneSeedState, type SeededObject } from "@/shared/lib/seeded"
import { restoreWithAdapter } from "@/core/object/adapter"
import type { ObjectPatch } from "@/core/object/descriptor"
import PanelSection from "@/shared/ui/PanelSection.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"
import DescriptorDock from "@/shared/ui/DescriptorDock.vue"
import { clientToSvg } from "@/shared/lib/svg"
import { deg, fmt } from "@/shared/lib/format"
import { triangleAdapter } from "./adapter"
import {
  angleLabelOffset,
  moveVertex,
  resetTriangle,
  sideMidpoint,
  type Point2,
  type TriangleState,
  type VertexId,
} from "./model"

const props = defineProps<{ seeded?: SeededObject<TriangleState> }>()
const emit = defineEmits<{ change: [state: TriangleState] }>()

const state = ref<TriangleState>(
  props.seeded ? cloneSeedState(props.seeded.state) : resetTriangle(),
)
const dragging = ref<VertexId | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)

const identity = computed(() => props.seeded?.identity)
const descriptor = computed(() => triangleAdapter.describe(state.value, identity.value))
watch(state, (next) => emit("change", next))
const verts = computed(() => state.value.vertices)
const points = computed(
  () =>
    `${verts.value.A.x},${verts.value.A.y} ${verts.value.B.x},${verts.value.B.y} ${verts.value.C.x},${verts.value.C.y}`,
)

const labels = computed(() => {
  const { A, B, C } = verts.value
  return {
    a: sideMidpoint(B, C),
    b: sideMidpoint(A, C),
    c: sideMidpoint(A, B),
    A: angleLabelOffset(A, B, C),
    B: angleLabelOffset(B, A, C),
    C: angleLabelOffset(C, A, B),
  }
})

function onPointerDown(id: VertexId, event: PointerEvent) {
  dragging.value = id
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value || !svgRef.value) return
  const point = clientToSvg(svgRef.value, event.clientX, event.clientY)
  state.value = moveVertex(state.value, dragging.value, point)
}

function onPointerUp() {
  dragging.value = null
}

function onPatch(patch: ObjectPatch) {
  state.value = triangleAdapter.applyPatch(state.value, patch).state
}

function restoreObject(input: unknown): { ok: boolean; message: string } {
  const result = restoreWithAdapter(triangleAdapter, input)
  if (!result.ok) return { ok: false, message: result.message }
  state.value = result.state
  return { ok: true, message: "已从描述恢复对象" }
}

function vertexList(): Array<{ id: VertexId; point: Point2 }> {
  return [
    { id: "A", point: verts.value.A },
    { id: "B", point: verts.value.B },
    { id: "C", point: verts.value.C },
  ]
}
</script>

<template>
  <div class="layout">
    <aside class="side">
      <PanelSection title="对象说明" hint="几何约束型对象。顶点是结构，边长/内角/面积是派生属性。">
        <p class="copy">
          拖动任意顶点，模型会重新计算三边、三角与面积。SVG 只读取状态，不保存第二套几何数据。
        </p>
      </PanelSection>
      <ObjectInspector
        :descriptor="descriptor"
        hint="只读属性由几何定律派生；可写属性与行为走统一 patch。"
        @patch="onPatch"
      />
    </aside>

    <section class="stage" aria-label="三角形可视化">
      <svg
        ref="svgRef"
        viewBox="0 0 600 400"
        class="canvas"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(28,25,20,0.06)" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="600" height="400" fill="url(#grid)" rx="18" />
        <polygon :points="points" class="fill" />
        <polyline
          v-if="state.showHelpers"
          :points="`${verts.A.x},${verts.A.y} ${verts.B.x},${verts.B.y} ${verts.C.x},${verts.C.y} ${verts.A.x},${verts.A.y}`"
          class="helpers"
        />
        <line :x1="verts.A.x" :y1="verts.A.y" :x2="verts.B.x" :y2="verts.B.y" class="edge" />
        <line :x1="verts.B.x" :y1="verts.B.y" :x2="verts.C.x" :y2="verts.C.y" class="edge" />
        <line :x1="verts.C.x" :y1="verts.C.y" :x2="verts.A.x" :y2="verts.A.y" class="edge" />

        <g v-if="state.showHelpers" class="annotations">
          <text :x="labels.a.x" :y="labels.a.y - 8">a {{ fmt(state.sides.a) }}</text>
          <text :x="labels.b.x" :y="labels.b.y - 8">b {{ fmt(state.sides.b) }}</text>
          <text :x="labels.c.x" :y="labels.c.y + 18">c {{ fmt(state.sides.c) }}</text>
          <text :x="labels.A.x" :y="labels.A.y">{{ deg(state.angles.A) }}</text>
          <text :x="labels.B.x" :y="labels.B.y">{{ deg(state.angles.B) }}</text>
          <text :x="labels.C.x" :y="labels.C.y">{{ deg(state.angles.C) }}</text>
        </g>

        <g
          v-for="item in vertexList()"
          :key="item.id"
          class="vertex"
          @pointerdown="onPointerDown(item.id, $event)"
        >
          <circle :cx="item.point.x" :cy="item.point.y" r="12" />
          <text :x="item.point.x" :y="item.point.y + 4">{{ item.id }}</text>
        </g>
      </svg>
    </section>

    <aside class="side controls">
      <DescriptorDock :descriptor="descriptor" :restore-object="restoreObject" />
      <PanelSection title="运行提示">
        <ul class="tips">
          <li>按住顶点拖动，对象描述与属性同步刷新。</li>
          <li>面积使用叉积公式，角度使用向量夹角。</li>
          <li>可导出 JSON 描述，校验后恢复同一对象。</li>
        </ul>
      </PanelSection>
    </aside>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr) minmax(220px, 280px);
  gap: 1rem;
  min-height: 0;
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

.canvas {
  width: 100%;
  height: 100%;
  min-height: 420px;
  touch-action: none;
  border-radius: 18px;
  background: linear-gradient(180deg, #fffdf8, #f7f1e6);
}

.fill {
  fill: rgba(15, 110, 86, 0.14);
  transition: points 40ms linear;
}

.edge {
  stroke: #1c1914;
  stroke-width: 2.5;
  stroke-linecap: round;
}

.helpers {
  fill: none;
  stroke: rgba(15, 110, 86, 0.35);
  stroke-width: 1.5;
  stroke-dasharray: 6 6;
}

.annotations text {
  fill: var(--ink-soft);
  font-size: 12px;
  font-family: var(--font-mono);
  text-anchor: middle;
  pointer-events: none;
}

.vertex {
  cursor: grab;
}

.vertex:active {
  cursor: grabbing;
}

.vertex circle {
  fill: #fffdf8;
  stroke: var(--accent);
  stroke-width: 3;
  filter: drop-shadow(0 6px 10px rgba(15, 110, 86, 0.18));
  transition: r 160ms ease;
}

.vertex:hover circle {
  r: 14;
}

.vertex text {
  fill: var(--ink);
  font-size: 12px;
  font-weight: 600;
  text-anchor: middle;
  pointer-events: none;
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
  transition:
    transform 160ms ease,
    background 160ms ease,
    border-color 160ms ease;
}

button:hover {
  transform: translateY(-1px);
  border-color: rgba(15, 110, 86, 0.35);
}

button.primary {
  background: var(--accent);
  border-color: transparent;
  color: #f7fff9;
}

@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
