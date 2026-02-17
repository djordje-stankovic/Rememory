<script setup lang="ts">
defineProps<{
  position: 'top' | 'bottom'
}>()
</script>

<template>
  <div
    class="absolute left-0 right-0 h-16 pointer-events-none z-10"
    :class="[
      position === 'top' ? 'top-0' : 'bottom-0'
    ]"
  >
    <div
      class="w-full h-full"
      :class="[
        position === 'top'
          ? 'bg-gradient-to-b from-[var(--bg-primary)] to-transparent'
          : 'bg-gradient-to-t from-[var(--bg-primary)] to-transparent'
      ]"
    />
  </div>
</template>
