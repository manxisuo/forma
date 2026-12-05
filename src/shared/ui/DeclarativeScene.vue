<script setup lang="ts">
import { computed } from "vue"
import { bindScene } from "@/core/declarative/svg/bind"
import type { Env } from "@/core/declarative/expression"
import type { SvgNode } from "@/core/declarative/svg/types"
import DeclarativeSceneNode from "./DeclarativeSceneNode.vue"

/**
 * Generic renderer for a validated declarative scene. Bindings are evaluated against `env`
 * on every render; the output is plain whitelisted SVG (no v-html, no handlers from data).
 * Click handlers only emit an event id upward.
 */
const props = defineProps<{ scene: SvgNode; env: Env }>()
const emit = defineEmits<{ event: [eventId: string] }>()

const bound = computed(() => bindScene(props.scene, props.env))
</script>

<template>
  <div class="declarative-scene" data-testid="declarative-scene">
    <DeclarativeSceneNode
      v-if="bound.tree"
      :node="bound.tree"
      root
      @event="emit('event', $event)"
    />
    <p v-if="bound.errors.length" class="scene-errors" role="alert">
      场景绑定出错：{{ bound.errors[0] }}
    </p>
  </div>
</template>

<style scoped>
.declarative-scene {
  width: 100%;
  height: 100%;
  display: grid;
  align-content: center;
}

.declarative-scene :deep(.dscene-root) {
  width: 100%;
  height: 100%;
  min-height: 420px;
  max-height: 560px;
  border-radius: 18px;
  background: linear-gradient(180deg, #f7f1e6, #efe6d7);
}

.scene-errors {
  margin: 0.5rem 0 0;
  color: var(--warn);
  font-size: 0.85rem;
}
</style>
