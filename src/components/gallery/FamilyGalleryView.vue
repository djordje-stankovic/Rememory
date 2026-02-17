<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { useGalleryView } from '../../composables/useGalleryView'
import { useTheme } from '../../composables/useTheme'
import GalleryGrid from './GalleryGrid.vue'
import GalleryTimelineSlider from './GalleryTimelineSlider.vue'
import GalleryPhotoModal from './GalleryPhotoModal.vue'
import GalleryFadeOverlay from './GalleryFadeOverlay.vue'

const { isDark } = useTheme()

// Generate random star positions once
const stars = ref<Array<{ x: number; y: number; r: number }>>([])
for (let i = 0; i < 80; i++) {
  stars.value.push({
    x: Math.random() * 100,
    y: Math.random() * 100,
    r: Math.random() * 1.2 + 0.3
  })
}

const { currentFamilyId, currentFamilyName } = useFamilyTree()
const {
  isLoadingPhotos,
  familyPhotos,
  timelineData,
  visibleRange,
  selectedPhoto,
  loadFamilyPhotos,
  cleanupBlobUrls
} = useGalleryView()

// Reference to the grid component for scroll control
let gridScrollToIndex: ((index: number) => void) | null = null

// Load photos when family changes
watch(currentFamilyId, async (familyId) => {
  await loadFamilyPhotos(familyId)
}, { immediate: true })

// Handle timeline year click - scroll grid to that period
const handleTimelineYearClick = (startIndex: number) => {
  if (gridScrollToIndex) {
    gridScrollToIndex(startIndex)
  }
}

// Handle grid scroll registration event
const handleRegisterScroll = (fn: (index: number) => void) => {
  gridScrollToIndex = fn
}

onMounted(() => {
  loadFamilyPhotos(currentFamilyId.value)
})

onUnmounted(() => {
  cleanupBlobUrls()
})
</script>

<template>
  <div class="absolute inset-0 overflow-hidden" :style="{ backgroundColor: isDark ? '#0a0a0f' : '#ffffff' }">
    <!-- Star field background (dark mode only) -->
    <svg v-if="isDark" class="absolute inset-0 w-full h-full pointer-events-none">
      <circle
        v-for="(star, i) in stars"
        :key="i"
        :cx="`${star.x}%`"
        :cy="`${star.y}%`"
        :r="star.r"
        fill="rgba(255,255,255,0.3)"
      />
    </svg>
    <!-- Bottom gradient overlay (dark mode only) -->
    <div
      v-if="isDark"
      class="absolute inset-x-0 bottom-0 h-[20%] pointer-events-none bg-gradient-to-t from-[#1a1a2e]/30 to-transparent"
    ></div>
    <!-- Loading State -->
    <div
      v-if="isLoadingPhotos"
      class="absolute inset-0 flex items-center justify-center z-20"
    >
      <div class="flex items-center gap-3 text-theme-muted">
        <svg class="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        <span>Loading photos...</span>
      </div>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="familyPhotos.length === 0"
      class="absolute inset-0 flex flex-col items-center justify-center text-center px-8 z-20"
    >
      <svg class="w-16 h-16 text-theme-muted/50 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      <h3 class="text-lg font-medium text-theme-primary mb-2">No Photos Found</h3>
      <p class="text-sm text-theme-muted max-w-sm">
        <template v-if="currentFamilyName">
          No photos have been tagged with members of the {{ currentFamilyName }} family yet.
          Upload photos and tag family members to see them here.
        </template>
        <template v-else>
          Select a family to view their photo gallery.
        </template>
      </p>
    </div>

    <!-- Photo Grid (full screen) -->
    <GalleryGrid
      v-else
      :photos="familyPhotos"
      @register-scroll="handleRegisterScroll"
    />

    <!-- Top Fade Overlay -->
    <GalleryFadeOverlay position="top" />

    <!-- Bottom Fade Overlay -->
    <GalleryFadeOverlay position="bottom" />

    <!-- Floating Timeline Slider (left side) -->
    <GalleryTimelineSlider
      v-if="familyPhotos.length > 0"
      :timeline-data="timelineData"
      :visible-range="visibleRange"
      :total-photos="familyPhotos.length"
      @year-click="handleTimelineYearClick"
    />

    <!-- Photo Modal -->
    <GalleryPhotoModal v-if="selectedPhoto" />
  </div>
</template>
