<script setup lang="ts">
import type { PendingConnectionDrag } from '../../types/treeBuilder'

defineProps<{
  connection: PendingConnectionDrag | null
}>()
</script>

<template>
  <g class="connection-line" v-if="connection">
    <!-- Glow shadow line (behind main line) -->
    <line
      :x1="connection.fromX"
      :y1="connection.fromY"
      :x2="connection.toX"
      :y2="connection.toY"
      class="drag-line-glow"
      :class="{ 'drag-line-glow-valid': connection.toPersonId !== undefined }"
    />

    <!-- Main solid line from source to cursor/target -->
    <line
      :x1="connection.fromX"
      :y1="connection.fromY"
      :x2="connection.toX"
      :y2="connection.toY"
      :class="[
        'drag-line',
        { 'drag-line-valid': connection.toPersonId !== undefined }
      ]"
    />

    <!-- Source indicator -->
    <circle
      :cx="connection.fromX"
      :cy="connection.fromY"
      r="10"
      class="source-indicator"
    />
    <circle
      :cx="connection.fromX"
      :cy="connection.fromY"
      r="5"
      class="source-indicator-inner"
    />

    <!-- Target indicator (when hovering over a person) -->
    <g v-if="connection.toPersonId !== undefined">
      <circle
        :cx="connection.toX"
        :cy="connection.toY"
        r="14"
        class="target-indicator"
      />
      <circle
        :cx="connection.toX"
        :cy="connection.toY"
        r="14"
        class="target-indicator-pulse"
      />
    </g>

    <!-- Cursor indicator (when not over a person) -->
    <g v-else :transform="`translate(${connection.toX}, ${connection.toY})`">
      <circle r="8" class="cursor-indicator" />
      <line x1="-5" y1="0" x2="5" y2="0" class="cursor-cross" />
      <line x1="0" y1="-5" x2="0" y2="5" class="cursor-cross" />
    </g>

    <!-- Hint text -->
    <text
      :x="connection.toX"
      :y="connection.toY + 28"
      class="connection-hint"
      text-anchor="middle"
    >
      {{ connection.toPersonId !== undefined ? 'Klikni da povežeš' : 'Prevuci na drugu osobu' }}
    </text>
  </g>
</template>

<style scoped>
.connection-line {
  pointer-events: none;
}

/* Glow behind the main line */
.drag-line-glow {
  stroke: var(--color-primary);
  stroke-width: 10;
  stroke-linecap: round;
  opacity: 0.12;
  filter: blur(4px);
}

.drag-line-glow-valid {
  stroke-width: 14;
  opacity: 0.2;
}

/* Main connection line - solid, thicker */
.drag-line {
  stroke: var(--color-primary);
  stroke-width: 3;
  stroke-linecap: round;
  opacity: 0.85;
}

.drag-line-valid {
  stroke-width: 4;
  opacity: 1;
}

.source-indicator {
  fill: var(--color-primary);
  opacity: 0.25;
}

.source-indicator-inner {
  fill: var(--color-primary);
  opacity: 0.9;
}

.target-indicator {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 3;
  opacity: 0.9;
}

.target-indicator-pulse {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 2;
  animation: pulse-ring 1s ease-out infinite;
}

@keyframes pulse-ring {
  0% {
    r: 14;
    opacity: 0.8;
  }
  100% {
    r: 28;
    opacity: 0;
  }
}

.cursor-indicator {
  fill: var(--color-primary);
  opacity: 0.4;
}

.cursor-cross {
  stroke: white;
  stroke-width: 2;
  stroke-linecap: round;
}

.connection-hint {
  font-size: 12px;
  font-weight: 500;
  fill: var(--color-text-secondary);
  user-select: none;
}
</style>
