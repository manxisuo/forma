<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { restoreWithAdapter } from "@/core/object/adapter"
import type { ObjectPatch } from "@/core/object/descriptor"
import { SimulationClock } from "@/core/simulation/clock"
import PanelSection from "@/shared/ui/PanelSection.vue"
import ObjectInspector from "@/shared/ui/ObjectInspector.vue"
import DescriptorDock from "@/shared/ui/DescriptorDock.vue"
import { cloneSeedState, type SeededObject } from "@/shared/lib/seeded"
import { springAdapter } from "./adapter"
import { resetSpring, stepSpring, type SpringState } from "./model"

const props = defineProps<{ seeded?: SeededObject<SpringState> }>()
const emit = defineEmits<{ change: [state: SpringState] }>()

const state = ref<SpringState>(props.seeded ? cloneSeedState(props.seeded.state) : resetSpring())
const identity = computed(() => props.seeded?.identity)
const descriptor = computed(() => springAdapter.describe(state.value, identity.value))
watch(state, (next) => emit("change", next))

const clock = new SimulationClock(
  (dt) => {
    if (!state.value.running) return
    state.value = stepSpring(state.value, dt)
  },
  null,
  { dt: 1 / 120 },
)

onMounted(() => clock.start())
onBeforeUnmount(() => clock.stop())

watch(
  () => state.value.running,
  (running) => {
    if (running && !clock.isRunning) clock.start()
  },
)

const massY = 200
const eqX = 320
const scale = 70

const bobX = computed(() => eqX + state.value.x * scale)
const springPath = computed(() => buildSpringPath(120, massY, bobX.value - 18, massY, 10))

const chartPath = computed(() => {
  const hist = state.value.history
  if (hist.length < 2) return ""
  return hist
    .map((p, i) => {
      const x = (i / (hist.length - 1)) * 280
      const y = 70 - (p.x / 2) * 55
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${clampChart(y).toFixed(1)}`
    })
    .join(" ")
})

function clampChart(y: number) {
  return Math.min(130, Math.max(10, y))
}

function buildSpringPath(x1: number, y: number, x2: number, _y2: number, coils: number) {
  const coilsCount = Math.max(6, coils)
  const len = x2 - x1
  const amp = 16
  let d = `M ${x1} ${y}`
  for (let i = 0; i <= coilsCount; i += 1) {
    const t = i / coilsCount
    const x = x1 + len * t
    const yOff = i === 0 || i === coilsCount ? 0 : i % 2 === 0 ? -amp : amp
    d += ` L ${x} ${y + yOff}`
  }
  return d
}

function onPatch(patch: ObjectPatch) {
  state.value = springAdapter.applyPatch(state.value, patch).state
}

function restoreObject(input: unknown): { ok: boolean; message: string } {
  const result = restoreWithAdapter(springAdapter, input)
  if (!result.ok) return { ok: false, message: result.message }
  state.value = result.state
  return { ok: true, message: "已从描述恢复对象" }
}
</script>

<template>
  <div class="layout">
    <aside class="side">
      <PanelSection title="对象说明" hint="连续动态型对象。状态由固定步长积分推进。">
        <p class="copy">
          方程：m·a = -k·x - c·v。时钟只调用领域模型的 step，画面根据 x / v / a 渲染。
        </p>
      </PanelSection>
      <ObjectInspector
        :descriptor="descriptor"
        hint="改参数会立刻改变动力学；行为与属性共用同一 patch 通道。"
        @patch="onPatch"
      />
    </aside>

    <section class="stage" aria-label="弹簧振子可视化">
      <svg viewBox="0 0 640 360" class="canvas">
        <defs>
          <linearGradient id="wall" x1="0" x2="1">
            <stop offset="0%" stop-color="#d8cbb6" />
            <stop offset="100%" stop-color="#b9aa93" />
          </linearGradient>
        </defs>
        <rect x="40" y="40" width="560" height="280" rx="18" fill="#fffdf8" />
        <line x1="120" y1="80" x2="520" y2="80" class="guide" />
        <line :x1="eqX" y1="100" :x2="eqX" y2="300" class="eq" />
        <text :x="eqX + 8" y="118" class="label">x = 0</text>

        <rect x="88" y="150" width="32" height="100" rx="6" fill="url(#wall)" />
        <path :d="springPath" class="spring" />
        <circle :cx="bobX" :cy="massY" r="22" class="bob" />
        <line :x1="bobX" :y1="massY" :x2="bobX" :y2="massY + state.v * 18" class="vector v" />
        <line :x1="bobX" :y1="massY" :x2="bobX" :y2="massY + state.a * 8" class="vector a" />
        <text :x="bobX" :y="massY + 5" class="bob-label">m</text>

        <g transform="translate(330, 210)">
          <rect width="280" height="140" rx="12" class="chart-bg" />
          <line x1="0" y1="70" x2="280" y2="70" class="chart-axis" />
          <path :d="chartPath" class="chart" />
          <text x="12" y="24" class="label">x(t)</text>
        </g>
      </svg>
    </section>

    <aside class="side controls">
      <DescriptorDock :descriptor="descriptor" :restore-object="restoreObject" />
      <PanelSection title="图例">
        <ul class="tips">
          <li>绿色箭头：速度方向</li>
          <li>橙色箭头：加速度方向</li>
          <li>右侧曲线：位移随时间</li>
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
  border-radius: 18px;
  background: linear-gradient(180deg, #f7f1e6, #efe6d7);
}

.guide {
  stroke: rgba(28, 25, 20, 0.12);
  stroke-dasharray: 4 6;
}

.eq {
  stroke: rgba(154, 52, 18, 0.45);
  stroke-dasharray: 5 5;
}

.spring {
  fill: none;
  stroke: #1c1914;
  stroke-width: 2.4;
  stroke-linejoin: round;
}

.bob {
  fill: #0f6e56;
  filter: drop-shadow(0 10px 16px rgba(15, 110, 86, 0.28));
}

.bob-label {
  fill: #f7fff9;
  font-size: 13px;
  font-weight: 600;
  text-anchor: middle;
  pointer-events: none;
}

.vector {
  stroke-width: 3;
  stroke-linecap: round;
}

.vector.v {
  stroke: #0f6e56;
}

.vector.a {
  stroke: #9a3412;
}

.chart-bg {
  fill: rgba(255, 253, 248, 0.9);
  stroke: var(--line);
}

.chart-axis {
  stroke: rgba(28, 25, 20, 0.15);
}

.chart {
  fill: none;
  stroke: #0f6e56;
  stroke-width: 2;
}

.label {
  fill: var(--ink-soft);
  font-size: 12px;
  font-family: var(--font-mono);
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

label {
  display: grid;
  gap: 0.35rem;
  color: var(--ink-soft);
  font-size: 0.9rem;
}

input[type="range"] {
  width: 100%;
  accent-color: var(--accent);
}

button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.7rem 1rem;
  transition:
    transform 160ms ease,
    background 160ms ease;
}

button:hover {
  transform: translateY(-1px);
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
