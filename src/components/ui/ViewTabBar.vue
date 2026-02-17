<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  activeView: 'tree' | 'map' | 'gallery' | 'cosmic'
  isBuilderMode?: boolean
  isGeocoding?: boolean
  isLoadingPhotos?: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'change', view: 'tree' | 'map' | 'gallery' | 'cosmic'): void
}>()

const views = [
  { id: 'tree' as const, label: 'Tree', icon: 'tree' },
  { id: 'map' as const, label: 'Map', icon: 'map' },
  { id: 'gallery' as const, label: 'Gallery', icon: 'gallery' },
  { id: 'cosmic' as const, label: 'Cosmic', icon: 'cosmic' },
]

const isViewDisabled = (viewId: string) => {
  if (props.disabled) return true
  if (props.isBuilderMode && viewId !== 'tree') return true
  if (props.isGeocoding && viewId === 'map') return true
  return false
}

const isLoading = computed(() => {
  if (props.isGeocoding && props.activeView === 'map') return true
  if (props.isLoadingPhotos && props.activeView === 'gallery') return true
  return false
})
</script>

<template>
  <div class="inline-flex items-center bg-theme-secondary border border-theme rounded-xl p-1 shadow-lg">
    <button
      v-for="view in views"
      :key="view.id"
      @click="!isViewDisabled(view.id) && emit('change', view.id)"
      :disabled="isViewDisabled(view.id)"
      :class="[
        'relative flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200',
        activeView === view.id
          ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] shadow-sm'
          : 'text-theme-secondary hover:text-theme-primary hover:bg-theme-tertiary',
        isViewDisabled(view.id) ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      ]"
    >
      <!-- Tree icon -->
      <svg v-if="view.icon === 'tree'" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v18M12 7l-4 4M12 7l4 4M12 13l-6 5M12 13l6 5" />
      </svg>

      <!-- Map icon -->
      <svg v-else-if="view.icon === 'map'" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
      </svg>

      <!-- Gallery icon -->
      <svg v-else-if="view.icon === 'gallery'" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>

      <!-- Cosmic icon -->
      <svg v-else-if="view.icon === 'cosmic'" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <circle cx="12" cy="12" r="3" stroke-width="0" fill="currentColor" />
        <ellipse cx="12" cy="12" rx="9" ry="5" stroke-width="2" transform="rotate(-25 12 12)" />
      </svg>

      <span class="hidden sm:inline">{{ view.label }}</span>

      <!-- Loading spinner overlay -->
      <div
        v-if="isLoading && activeView === view.id"
        class="absolute inset-0 flex items-center justify-center bg-inherit rounded-lg"
      >
        <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
      </div>
    </button>
  </div>
</template>
