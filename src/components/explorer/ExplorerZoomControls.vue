<script setup lang="ts">
defineEmits<{
  zoomIn: []
  zoomOut: []
  resetZoom: []
}>()
</script>

<template>
  <div class="absolute bottom-4 right-4 z-[1001] flex flex-col gap-1">
    <button
      @click="$emit('zoomIn')"
      class="w-7 h-7 bg-theme-secondary border border-theme rounded-lg shadow-lg
             text-theme-secondary/80 hover:text-theme-primary flex items-center justify-center transition-colors"
      title="Zoom in"
    >
      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v12m6-6H6" />
      </svg>
    </button>
    <button
      @click="$emit('zoomOut')"
      class="w-7 h-7 bg-theme-secondary border border-theme rounded-lg shadow-lg
             text-theme-secondary/80 hover:text-theme-primary flex items-center justify-center transition-colors"
      title="Zoom out"
    >
      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 12H6" />
      </svg>
    </button>
    <button
      @click="$emit('resetZoom')"
      class="w-7 h-7 bg-theme-secondary border border-theme rounded-lg shadow-lg
             text-theme-secondary/80 hover:text-theme-primary flex items-center justify-center transition-colors"
      title="Reset view"
    >
      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
      </svg>
    </button>
  </div>
</template>
