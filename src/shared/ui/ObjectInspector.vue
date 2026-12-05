<script setup lang="ts">
import type { ObjectDescriptor, ObjectPatch, PropertyValue } from "@/core/object/descriptor"
import { formatPropertyValue } from "@/core/object/inspect"
import PanelSection from "./PanelSection.vue"

const props = defineProps<{
  descriptor: ObjectDescriptor
  title?: string
  hint?: string
}>()

const emit = defineEmits<{
  patch: [ObjectPatch]
}>()

function onBoolean(key: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  emit("patch", { op: "setProperty", key, value: checked })
}

function onNumber(key: string, event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  emit("patch", { op: "setProperty", key, value })
}

function invoke(behaviorId: string) {
  emit("patch", { op: "invoke", behaviorId })
}

function display(value: PropertyValue | undefined, key: string): string {
  const def = props.descriptor.propertyDefs.find((item) => item.key === key)
  if (!def) return String(value ?? "—")
  return formatPropertyValue(def, value)
}
</script>

<template>
  <div class="inspector">
    <PanelSection :title="title ?? '对象属性'" :hint="hint">
      <dl class="props">
        <div v-for="def in descriptor.propertyDefs" :key="def.key" class="row">
          <dt>{{ def.label }}</dt>
          <dd>
            <label v-if="def.writable && def.type === 'boolean'" class="bool">
              <input
                type="checkbox"
                :checked="Boolean(descriptor.properties[def.key])"
                @change="onBoolean(def.key, $event)"
              />
              <span>{{ descriptor.properties[def.key] ? "开" : "关" }}</span>
            </label>
            <input
              v-else-if="def.writable && def.type === 'number'"
              type="range"
              :min="def.min"
              :max="def.max"
              :step="def.step ?? 0.1"
              :value="Number(descriptor.properties[def.key])"
              @input="onNumber(def.key, $event)"
            />
            <template v-else>
              <span class="mono">{{ display(descriptor.properties[def.key], def.key) }}</span>
              <span v-if="def.unit && def.type !== 'boolean'" class="unit">{{ def.unit }}</span>
            </template>
          </dd>
        </div>
      </dl>
    </PanelSection>

    <PanelSection
      v-if="descriptor.behaviors.length"
      title="对象行为"
      hint="行为通过 patch 进入领域模型，而不是直接改 DOM。"
    >
      <div class="actions">
        <button
          v-for="behavior in descriptor.behaviors"
          :key="behavior.id"
          type="button"
          :disabled="behavior.enabled === false"
          :class="{ primary: behavior.id !== 'reset' }"
          @click="invoke(behavior.id)"
        >
          {{ behavior.label }}
        </button>
      </div>
    </PanelSection>
  </div>
</template>

<style scoped>
.inspector {
  display: grid;
  gap: 1.25rem;
}

.props {
  display: grid;
  gap: 0.55rem;
  margin: 0;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: center;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--line);
}

dt {
  color: var(--ink-soft);
  font-size: 0.92rem;
}

dd {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-weight: 500;
  min-width: 0;
  flex: 1;
  justify-content: flex-end;
}

.unit {
  color: var(--ink-soft);
  font-size: 0.78rem;
  font-weight: 400;
}

.bool {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.9rem;
}

input[type="range"] {
  width: min(140px, 100%);
  accent-color: var(--accent);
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

button:hover:not(:disabled) {
  transform: translateY(-1px);
}

button.primary {
  background: var(--accent-soft);
  border-color: rgba(15, 110, 86, 0.25);
}

button:disabled {
  opacity: 0.45;
}
</style>
