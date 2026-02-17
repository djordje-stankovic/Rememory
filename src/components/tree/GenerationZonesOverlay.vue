<script setup lang="ts">
import { computed } from 'vue'
import type { GenerationZone } from '../../types/treeBuilder'

const props = defineProps<{
  zones: GenerationZone[]
  isDragging: boolean
  targetGeneration: number | null
  canvasWidth: number
}>()

// Only show zones when dragging
const visibleZones = computed(() => {
  if (!props.isDragging) return []
  return props.zones
})
</script>

<template>
  <g class="generation-zones" v-if="isDragging">
    <!-- Zone backgrounds -->
    <g v-for="zone in visibleZones" :key="zone.generation">
      <!-- Zone background -->
      <rect
        :x="0"
        :y="zone.yStart"
        :width="canvasWidth"
        :height="zone.yEnd - zone.yStart"
        :class="[
          'zone-bg',
          {
            'zone-unlocked': zone.isUnlocked,
            'zone-locked': !zone.isUnlocked,
            'zone-active': targetGeneration === zone.generation && zone.isUnlocked,
            'zone-invalid': targetGeneration === zone.generation && !zone.isUnlocked
          }
        ]"
      />

      <!-- Zone border (dashed line) -->
      <line
        :x1="0"
        :y1="zone.yEnd"
        :x2="canvasWidth"
        :y2="zone.yEnd"
        class="zone-border"
        :class="{ 'zone-border-unlocked': zone.isUnlocked }"
      />

      <!-- Zone label -->
      <text
        :x="60"
        :y="(zone.yStart + zone.yEnd) / 2"
        class="zone-label"
        :class="{ 'zone-label-unlocked': zone.isUnlocked }"
        dominant-baseline="middle"
      >
        {{ zone.label }}
        <tspan v-if="!zone.isUnlocked" class="zone-locked-indicator"> (zaključano)</tspan>
      </text>
    </g>
  </g>
</template>

<style scoped>
.zone-bg {
  transition: fill 0.15s ease;
}

.zone-unlocked {
  fill: rgba(74, 222, 128, 0.05);
}

.zone-locked {
  fill: rgba(248, 113, 113, 0.03);
}

.zone-active {
  fill: rgba(74, 222, 128, 0.15);
}

.zone-invalid {
  fill: rgba(248, 113, 113, 0.1);
}

.zone-border {
  stroke: var(--color-border);
  stroke-width: 1;
  stroke-dasharray: 8, 4;
  opacity: 0.5;
}

.zone-border-unlocked {
  stroke: var(--color-primary);
  opacity: 0.7;
}

.zone-label {
  font-size: 14px;
  fill: var(--color-text-secondary);
  opacity: 0.6;
  font-weight: 500;
  user-select: none;
}

.zone-label-unlocked {
  fill: var(--color-primary);
  opacity: 0.9;
}

.zone-locked-indicator {
  font-size: 11px;
  font-weight: normal;
  opacity: 0.7;
}

/* Dark mode adjustments */
:root.dark .zone-unlocked {
  fill: rgba(74, 222, 128, 0.08);
}

:root.dark .zone-locked {
  fill: rgba(248, 113, 113, 0.05);
}

:root.dark .zone-active {
  fill: rgba(74, 222, 128, 0.2);
}
</style>
