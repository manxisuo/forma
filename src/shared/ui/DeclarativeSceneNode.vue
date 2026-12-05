<script setup lang="ts">
import { computed } from "vue"
import type { BoundSvgNode } from "@/core/declarative/svg/types"

const props = defineProps<{ node: BoundSvgNode; root?: boolean }>()
const emit = defineEmits<{ event: [eventId: string] }>()

const attrs = computed(() =>
  props.root ? { preserveAspectRatio: "xMidYMid meet", ...props.node.attrs } : props.node.attrs,
)
const style = computed(() =>
  props.node.click ? { ...props.node.style, cursor: "pointer" } : props.node.style,
)

function onClick() {
  if (props.node.click) emit("event", props.node.click)
}
</script>

<template>
  <component
    :is="node.type"
    v-bind="attrs"
    :style="style"
    :class="root ? 'dscene-root' : undefined"
    :data-click="node.click"
    @click="onClick"
  >
    <template v-if="node.text !== undefined">{{ node.text }}</template>
    <DeclarativeSceneNode
      v-for="child in node.children"
      :key="child.key"
      :node="child"
      @event="emit('event', $event)"
    />
  </component>
</template>
