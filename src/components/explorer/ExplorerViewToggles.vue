<script setup lang="ts">
defineProps<{
  isMapViewActive: boolean
  isGalleryViewActive: boolean
  isCosmicViewActive: boolean
  isTimelineMapActive: boolean
  isBuilderMode: boolean
  isGeocoding: boolean
  isLoadingPhotos: boolean
  geocodingProgress: { current: number; total: number }
  showPersonPanel: boolean
  showContributeModal: boolean
}>()

defineEmits<{
  toggleTreeView: []
  toggleMapView: []
  toggleGalleryView: []
  toggleCosmicView: []
  toggleTimelineMap: []
}>()
</script>

<template>
  <div
    class="absolute bottom-4 z-[1001] transition-all duration-300 flex flex-col gap-2"
    :class="showContributeModal ? 'opacity-40 blur-sm pointer-events-none' : ''"
    :style="{ left: showPersonPanel ? '416px' : '16px' }"
  >
    <!-- Tree View Toggle -->
    <div class="group relative">
      <button
        @click="$emit('toggleTreeView')"
        :disabled="isBuilderMode || (!isMapViewActive && !isGalleryViewActive && !isCosmicViewActive && !isTimelineMapActive)"
        class="w-9 h-9 bg-theme-secondary border border-theme rounded-lg shadow-lg
               text-theme-secondary/80 hover:text-theme-primary hover:bg-theme-tertiary disabled:opacity-50
               flex items-center justify-center transition-colors relative z-10"
        :class="!isMapViewActive && !isGalleryViewActive && !isCosmicViewActive && !isTimelineMapActive ? 'ring-2 ring-[var(--accent-bg)] ring-offset-1' : ''"
      >
        <!-- Tree Icon -->
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v18M12 7l-4 4M12 7l4 4M12 13l-6 5M12 13l6 5" />
        </svg>
      </button>
      <!-- Slide-out label -->
      <span class="absolute left-full top-1/2 -translate-y-1/2 ml-0 pl-2 pr-3 py-1.5 bg-theme-secondary border border-theme rounded-r-lg shadow-lg
                   text-xs font-medium text-theme-primary whitespace-nowrap
                   opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
                   transition-all duration-200 pointer-events-none">
        Tree
      </span>
    </div>

    <!-- Map View Toggle -->
    <div class="group relative">
      <button
        @click="$emit('toggleMapView')"
        :disabled="isGeocoding || isBuilderMode || isGalleryViewActive"
        class="w-9 h-9 bg-theme-secondary border border-theme rounded-lg shadow-lg
               text-theme-secondary/80 hover:text-theme-primary hover:bg-theme-tertiary disabled:opacity-50
               flex items-center justify-center transition-colors relative z-10"
        :class="isMapViewActive ? 'ring-2 ring-[var(--accent-bg)] ring-offset-1' : ''"
      >
        <!-- Map Icon -->
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
        <!-- Loading spinner -->
        <svg v-if="isGeocoding" class="w-4 h-4 animate-spin absolute" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
      </button>
      <!-- Slide-out label -->
      <span class="absolute left-full top-1/2 -translate-y-1/2 ml-0 pl-2 pr-3 py-1.5 bg-theme-secondary border border-theme rounded-r-lg shadow-lg
                   text-xs font-medium text-theme-primary whitespace-nowrap
                   opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
                   transition-all duration-200 pointer-events-none">
        Map
      </span>
    </div>

    <!-- Gallery View Toggle -->
    <div class="group relative">
      <button
        @click="$emit('toggleGalleryView')"
        :disabled="isBuilderMode || isMapViewActive"
        class="w-9 h-9 bg-theme-secondary border border-theme rounded-lg shadow-lg
               text-theme-secondary/80 hover:text-theme-primary hover:bg-theme-tertiary disabled:opacity-50
               flex items-center justify-center transition-colors relative z-10"
        :class="isGalleryViewActive ? 'ring-2 ring-[var(--accent-bg)] ring-offset-1' : ''"
      >
        <!-- Gallery Icon -->
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <!-- Loading spinner -->
        <svg v-if="isLoadingPhotos && isGalleryViewActive" class="w-4 h-4 animate-spin absolute" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
      </button>
      <!-- Slide-out label -->
      <span class="absolute left-full top-1/2 -translate-y-1/2 ml-0 pl-2 pr-3 py-1.5 bg-theme-secondary border border-theme rounded-r-lg shadow-lg
                   text-xs font-medium text-theme-primary whitespace-nowrap
                   opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
                   transition-all duration-200 pointer-events-none">
        Gallery
      </span>
    </div>

    <!-- Cosmic View Toggle -->
    <div class="group relative">
      <button
        @click="$emit('toggleCosmicView')"
        :disabled="isBuilderMode || isMapViewActive || isGalleryViewActive"
        class="w-9 h-9 bg-theme-secondary border border-theme rounded-lg shadow-lg
               text-theme-secondary/80 hover:text-theme-primary hover:bg-theme-tertiary disabled:opacity-50
               flex items-center justify-center transition-colors relative z-10"
        :class="isCosmicViewActive ? 'ring-2 ring-[var(--accent-bg)] ring-offset-1' : ''"
      >
        <!-- Orbit Icon (star with orbiting body) -->
        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <!-- Central star/sun -->
          <circle cx="12" cy="12" r="4" stroke-width="0" fill="currentColor" />
          <!-- Orbit ring -->
          <ellipse cx="12" cy="12" rx="10" ry="6" stroke-width="2" transform="rotate(-25 12 12)" />
          <!-- Orbiting body -->
          <circle cx="21" cy="8" r="2.5" stroke-width="0" fill="currentColor" />
        </svg>
      </button>
      <!-- Slide-out label -->
      <span class="absolute left-full top-1/2 -translate-y-1/2 ml-0 pl-2 pr-3 py-1.5 bg-theme-secondary border border-theme rounded-r-lg shadow-lg
                   text-xs font-medium text-theme-primary whitespace-nowrap
                   opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
                   transition-all duration-200 pointer-events-none">
        Cosmic
      </span>
    </div>

    <!-- Timeline Map Toggle -->
    <div class="group relative">
      <button
        @click="$emit('toggleTimelineMap')"
        :disabled="isBuilderMode"
        class="w-9 h-9 bg-theme-secondary border border-theme rounded-lg shadow-lg
               text-theme-secondary/80 hover:text-theme-primary hover:bg-theme-tertiary disabled:opacity-50
               flex items-center justify-center transition-colors relative z-10"
        :class="isTimelineMapActive ? 'ring-2 ring-[var(--accent-bg)] ring-offset-1' : ''"
      >
        <!-- Clock/Timeline Icon -->
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <circle cx="12" cy="12" r="9" stroke-width="2" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 7v5l3 3" />
        </svg>
      </button>
      <!-- Slide-out label -->
      <span class="absolute left-full top-1/2 -translate-y-1/2 ml-0 pl-2 pr-3 py-1.5 bg-theme-secondary border border-theme rounded-r-lg shadow-lg
                   text-xs font-medium text-theme-primary whitespace-nowrap
                   opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
                   transition-all duration-200 pointer-events-none">
        Timeline
      </span>
    </div>

    <!-- Geocoding progress -->
    <div
      v-if="isGeocoding"
      class="px-4 py-2 bg-theme-secondary border border-theme rounded-lg shadow-lg text-xs text-theme-muted"
    >
      Geocoding {{ geocodingProgress.current }}/{{ geocodingProgress.total }}
    </div>
  </div>
</template>
