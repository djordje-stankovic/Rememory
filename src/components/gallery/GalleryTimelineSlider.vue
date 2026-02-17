<script setup lang="ts">
import { computed } from 'vue'
import type { TimelinePeriod } from '../../utils/galleryUtils'

const props = defineProps<{
  timelineData: TimelinePeriod[]
  visibleRange: { start: number; end: number }
  totalPhotos: number
}>()

const emit = defineEmits<{
  yearClick: [startIndex: number]
}>()

// Only show timeline if there are multiple time periods
const shouldShow = computed(() => props.timelineData.length > 1)

// Find current period
const currentPeriod = computed(() => {
  const midIndex = Math.floor((props.visibleRange.start + props.visibleRange.end) / 2)
  return props.timelineData.find(
    period => midIndex >= period.startIndex && midIndex <= period.endIndex
  )
})

// Handle year click
const handleYearClick = (startIndex: number) => {
  emit('yearClick', startIndex)
}
</script>

<template>
  <div
    v-if="shouldShow"
    class="absolute left-4 top-1/2 -translate-y-1/2 z-30"
  >
    <!-- Compact vertical list of years -->
    <div class="flex flex-col gap-1 bg-black/50 backdrop-blur-sm rounded-lg px-2 py-2">
      <button
        v-for="period in timelineData"
        :key="period.year"
        class="px-2 py-1 text-xs font-medium rounded transition-all whitespace-nowrap"
        :class="[
          currentPeriod?.year === period.year
            ? 'bg-[var(--accent-bg)] text-white'
            : 'text-white/70 hover:text-white hover:bg-white/10'
        ]"
        @click="handleYearClick(period.startIndex)"
        :title="`${period.photoCount} photos`"
      >
        {{ period.label }}
      </button>
    </div>
  </div>
</template>
