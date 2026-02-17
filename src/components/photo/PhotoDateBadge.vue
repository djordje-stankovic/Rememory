<script setup lang="ts">
import { computed } from 'vue'
import { formatPhotoDate } from '../../utils/dateUtils'

const props = defineProps<{
  date?: string
  approximate?: boolean
  yearOnly?: boolean
}>()

const formattedDate = computed(() => {
  return formatPhotoDate(props.date, props.approximate, props.yearOnly)
})
</script>

<template>
  <div v-if="formattedDate" class="photo-date-badge">
    {{ formattedDate }}
  </div>
</template>

<style scoped>
.photo-date-badge {
  position: absolute;
  top: 4px;
  left: 4px;
  background: rgba(0, 0, 0, 0.6);
  color: white;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  z-index: 10;
}
</style>
