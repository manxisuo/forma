<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { SimulationClock } from "@/core/simulation/clock"
import PanelSection from "@/shared/ui/PanelSection.vue"
import PropertyList from "@/shared/ui/PropertyList.vue"
import {
  resetSpring,
  setSpringParam,
  setSpringRunning,
  springPropertyRows,
  stepSpring,
  type SpringParams,
  type SpringState,
} from "./model"

const state = ref<SpringState>(resetSpring())
const rows = computed(() => springPropertyRows(state.value))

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

function toggle() {
  state.value = setSpringRunning(state.value, !state.value.running)
}

function stepOnce() {
  state.value = setSpringRunning(state.value, false)
  state.value = stepSpring(state.value, 1 / 60)
}

function reset() {
  state.value = resetSpring(state.value.params)
}

function onParam(key: keyof SpringParams, event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  state.value = setSpringParam(state.value, key, value)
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
      <PanelSection title="当前状态">
        <PropertyList :rows="rows" />
      </PanelSection>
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
      <PanelSection title="运行控制">
        <div class="actions">
          <button type="button" class="primary" @click="toggle">
            {{ state.running ? "暂停" : "继续" }}
          </button>
          <button type="button" @click="stepOnce">单步</button>
          <button type="button" @click="reset">重置</button>
        </div>
      </PanelSection>
      <PanelSection title="实验参数" hint="调节后加速度会立刻按新参数重算。">
        <label>
          <span>质量 m = {{ state.params.mass.toFixed(1) }}</span>
          <input
            type="range"
            min="0.2"
            max="5"
            step="0.1"
            :value="state.params.mass"
            @input="onParam('mass', $event)"
          />
        </label>
        <label>
          <span>劲度 k = {{ state.params.k.toFixed(1) }}</span>
          <input
            type="range"
            min="1"
            max="30"
            step="0.5"
            :value="state.params.k"
            @input="onParam('k', $event)"
          />
        </label>
        <label>
          <span>阻尼 c = {{ state.params.damping.toFixed(2) }}</span>
          <input
            type="range"
            min="0"
            max="4"
            step="0.05"
            :value="state.params.damping"
            @input="onParam('damping', $event)"
          />
        </label>
      </PanelSection>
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
