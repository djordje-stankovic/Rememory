<script setup lang="ts">
import { computed } from 'vue'
import type { DraggingNode } from '../../types/treeBuilder'
import { getGenerationLabel } from '../../types/treeBuilder'

const props = defineProps<{
  node: DraggingNode | null
}>()

const targetLabel = computed(() => {
  if (!props.node || props.node.targetGeneration === null) return ''
  return getGenerationLabel(props.node.targetGeneration)
})
</script>

<template>
  <g class="dragging-node" v-if="node">
    <!-- Ghost node circle -->
    <circle
      :cx="node.x"
      :cy="node.y"
      r="35"
      :class="[
        'ghost-circle',
        {
          'ghost-valid': node.isValidDrop,
          'ghost-invalid': !node.isValidDrop && node.targetGeneration !== null,
          'ghost-neutral': node.targetGeneration === null
        }
      ]"
    />

    <!-- Plus icon -->
    <g :transform="`translate(${node.x}, ${node.y})`">
      <line x1="-12" y1="0" x2="12" y2="0" class="plus-icon" :class="{ 'plus-valid': node.isValidDrop }" />
      <line x1="0" y1="-12" x2="0" y2="12" class="plus-icon" :class="{ 'plus-valid': node.isValidDrop }" />
    </g>

    <!-- Target generation label -->
    <text
      v-if="node.targetGeneration !== null"
      :x="node.x"
      :y="node.y + 55"
      class="target-label"
      :class="{ 'target-valid': node.isValidDrop, 'target-invalid': !node.isValidDrop }"
      text-anchor="middle"
    >
      {{ targetLabel }}
    </text>

    <!-- Drop hint -->
    <text
      :x="node.x"
      :y="node.y + 75"
      class="drop-hint"
      text-anchor="middle"
    >
      {{ node.isValidDrop ? 'Pusti da dodaš' : node.targetGeneration !== null ? 'Zaključano - dodaj prethodno koleno' : 'Prevuci u zonu' }}
    </text>
  </g>
</template>

<style scoped>
.dragging-node {
  pointer-events: none;
}

.ghost-circle {
  fill: var(--color-surface);
  stroke-width: 3;
  stroke-dasharray: 8, 4;
  opacity: 0.9;
  transition: all 0.15s ease;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.15));
}

.ghost-valid {
  stroke: var(--color-primary);
  fill: rgba(74, 222, 128, 0.1);
}

.ghost-invalid {
  stroke: #f87171;
  fill: rgba(248, 113, 113, 0.1);
}

.ghost-neutral {
  stroke: var(--color-border);
  fill: var(--color-surface);
}

.plus-icon {
  stroke: var(--color-text-secondary);
  stroke-width: 3;
  stroke-linecap: round;
  transition: stroke 0.15s ease;
}

.plus-valid {
  stroke: var(--color-primary);
}

.target-label {
  font-size: 14px;
  font-weight: 600;
  fill: var(--color-text-secondary);
  user-select: none;
}

.target-valid {
  fill: var(--color-primary);
}

.target-invalid {
  fill: #f87171;
}

.drop-hint {
  font-size: 11px;
  fill: var(--color-text-tertiary);
  user-select: none;
}

/* Dark mode */
:root.dark .ghost-circle {
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.4));
}

:root.dark .ghost-valid {
  fill: rgba(74, 222, 128, 0.15);
}

:root.dark .ghost-invalid {
  fill: rgba(248, 113, 113, 0.15);
}
</style>
