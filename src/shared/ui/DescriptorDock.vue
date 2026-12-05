<script setup lang="ts">
import { ref, watch } from "vue"
import type { ObjectDescriptor } from "@/core/object/descriptor"
import PanelSection from "./PanelSection.vue"

const props = defineProps<{
  descriptor: ObjectDescriptor
  /** Full restore path: structural + domain validation + hydrate. */
  restoreObject: (input: unknown) => { ok: boolean; message: string }
}>()

const draft = ref("")
const message = ref("")
const editing = ref(false)

function syncFromProps(nextMessage = "") {
  draft.value = JSON.stringify(props.descriptor, null, 2)
  editing.value = false
  message.value = nextMessage
}

watch(
  () => props.descriptor,
  () => {
    if (!editing.value) {
      draft.value = JSON.stringify(props.descriptor, null, 2)
    }
  },
  { immediate: true, deep: true },
)

function onEdit() {
  editing.value = true
}

function copy() {
  syncFromProps("已刷新为当前对象描述")
}

function restore() {
  try {
    const parsed: unknown = JSON.parse(draft.value)
    const result = props.restoreObject(parsed)
    if (!result.ok) {
      message.value = result.message
      return
    }
    editing.value = false
    message.value = result.message || "已从描述恢复对象"
  } catch (error) {
    message.value = error instanceof Error ? error.message : "JSON 解析失败"
  }
}
</script>

<template>
  <PanelSection
    title="对象描述"
    hint="恢复前会做通用校验 + 领域校验；state 是权威数据，properties 必须与其投影一致。"
  >
    <textarea v-model="draft" class="mono" rows="10" spellcheck="false" @input="onEdit" />
    <div class="actions">
      <button type="button" @click="copy">导出当前</button>
      <button type="button" class="primary" @click="restore">校验并恢复</button>
    </div>
    <p v-if="message" class="msg" data-testid="descriptor-message">{{ message }}</p>
  </PanelSection>
</template>

<style scoped>
textarea {
  width: 100%;
  resize: vertical;
  min-height: 160px;
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 0.75rem;
  background: rgba(255, 253, 248, 0.9);
  color: var(--ink);
  font-size: 0.75rem;
  line-height: 1.45;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.55rem;
}

button {
  border: 1px solid var(--line);
  background: var(--panel-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.65rem 0.9rem;
}

button.primary {
  background: var(--accent);
  border-color: transparent;
  color: #f7fff9;
}

.msg {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.85rem;
  line-height: 1.4;
}
</style>
