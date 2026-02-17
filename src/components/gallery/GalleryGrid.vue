<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useGalleryView } from '../../composables/useGalleryView'
import { calculateVisibleRange } from '../../utils/galleryUtils'
import type { PhotoWithMeta } from '../../utils/galleryUtils'
import PhotoDateBadge from '../photo/PhotoDateBadge.vue'

const props = defineProps<{
  photos: PhotoWithMeta[]
}>()

const emit = defineEmits<{
  (e: 'registerScroll', fn: (index: number) => void): void
}>()

const {
  getPhotoThumbnailUrl,
  getPhotoMediumUrl,
  selectPhoto,
  updateVisibleRange
} = useGalleryView()

// Grid configuration - 4 columns, 2 visible rows
const COLUMNS = 4
const GAP = 12
const BUFFER_ROWS = 2

// Refs
const containerRef = ref<HTMLDivElement | null>(null)
const scrollTop = ref(0)
const containerHeight = ref(0)
const containerWidth = ref(0)

// Track loaded high-res images
const loadedImages = ref<Set<number>>(new Set())

// Calculate item size based on container dimensions
// Target: 2 rows visible, 4 columns
const itemSize = computed(() => {
  if (!containerWidth.value || !containerHeight.value) return 200

  // Calculate width-based size (fill 4 columns)
  const availableWidth = containerWidth.value - 32 // Account for padding
  const widthBasedSize = Math.floor((availableWidth - (COLUMNS - 1) * GAP) / COLUMNS)

  // Calculate height-based size (2 rows visible)
  const availableHeight = containerHeight.value - 32 // Account for padding
  const heightBasedSize = Math.floor((availableHeight - GAP) / 2)

  // Use the smaller of the two to ensure photos fit
  return Math.min(widthBasedSize, heightBasedSize)
})

// Calculate total height of the virtual scroll area
const totalHeight = computed(() => {
  const totalRows = Math.ceil(props.photos.length / COLUMNS)
  return totalRows * (itemSize.value + GAP)
})

// Calculate grid width
const gridWidth = computed(() => {
  return COLUMNS * itemSize.value + (COLUMNS - 1) * GAP
})

// Calculate which items are visible
const visibleItems = computed(() => {
  if (!containerHeight.value || !itemSize.value) return []

  const rowHeight = itemSize.value + GAP
  const { start, end } = calculateVisibleRange(
    scrollTop.value,
    containerHeight.value,
    rowHeight,
    COLUMNS,
    props.photos.length,
    BUFFER_ROWS
  )

  // Update visible range for timeline sync
  updateVisibleRange(start, end)

  // Return items with their positions
  const items: Array<{
    photo: PhotoWithMeta
    index: number
    style: { transform: string; width: string; height: string }
  }> = []

  for (let i = start; i <= end && i < props.photos.length; i++) {
    const row = Math.floor(i / COLUMNS)
    const col = i % COLUMNS
    const x = col * (itemSize.value + GAP)
    const y = row * (itemSize.value + GAP)

    items.push({
      photo: props.photos[i],
      index: i,
      style: {
        transform: `translate(${x}px, ${y}px)`,
        width: `${itemSize.value}px`,
        height: `${itemSize.value}px`
      }
    })
  }

  return items
})

// Handle high-res image load
const onHighResLoad = (photoId: number) => {
  loadedImages.value.add(photoId)
}

// Check if high-res is loaded
const isHighResLoaded = (photoId: number | undefined) => {
  return photoId ? loadedImages.value.has(photoId) : false
}

// Handle scroll
const handleScroll = (e: Event) => {
  const target = e.target as HTMLDivElement
  scrollTop.value = target.scrollTop
}

// Scroll to a specific photo index
const scrollToIndex = (index: number) => {
  if (!containerRef.value) return

  const row = Math.floor(index / COLUMNS)
  const rowHeight = itemSize.value + GAP
  const targetScroll = row * rowHeight

  containerRef.value.scrollTo({
    top: targetScroll,
    behavior: 'smooth'
  })
}

// Handle photo click
const handlePhotoClick = (photo: PhotoWithMeta, index: number) => {
  selectPhoto(photo, index)
}

// Observe container size changes
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  if (containerRef.value) {
    containerHeight.value = containerRef.value.clientHeight
    containerWidth.value = containerRef.value.clientWidth

    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        containerHeight.value = entry.contentRect.height
        containerWidth.value = entry.contentRect.width
      }
    })
    resizeObserver.observe(containerRef.value)
  }

  // Register scroll function with parent
  emit('registerScroll', scrollToIndex)
})

onUnmounted(() => {
  if (resizeObserver) {
    resizeObserver.disconnect()
  }
})

// Reset scroll when photos change
watch(() => props.photos.length, () => {
  nextTick(() => {
    if (containerRef.value) {
      containerRef.value.scrollTop = 0
      scrollTop.value = 0
    }
    loadedImages.value.clear()
  })
})
</script>

<template>
  <div
    ref="containerRef"
    class="absolute inset-0 overflow-y-auto overflow-x-hidden scroll-smooth flex justify-center"
    @scroll="handleScroll"
  >
    <!-- Virtual scroll spacer -->
    <div
      class="relative py-4"
      :style="{ height: `${totalHeight + 32}px`, width: `${gridWidth}px` }"
    >
      <!-- Rendered items -->
      <div
        v-for="item in visibleItems"
        :key="item.photo.photo.id"
        class="absolute cursor-pointer group"
        :style="item.style"
        @click="handlePhotoClick(item.photo, item.index)"
      >
        <!-- Photo with blur-up loading -->
        <div class="relative w-full h-full overflow-hidden bg-theme-tertiary rounded">
          <!-- Thumbnail (blurry placeholder) -->
          <img
            :src="getPhotoThumbnailUrl(item.photo.photo)"
            :alt="item.photo.photo.description || 'Photo'"
            class="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
            :class="isHighResLoaded(item.photo.photo.id) ? 'opacity-0' : 'opacity-100 blur-sm scale-105'"
          />

          <!-- High-res image -->
          <img
            :src="getPhotoMediumUrl(item.photo.photo)"
            :alt="item.photo.photo.description || 'Photo'"
            class="absolute inset-0 w-full h-full object-cover transition-all duration-300 group-hover:scale-105"
            :class="isHighResLoaded(item.photo.photo.id) ? 'opacity-100' : 'opacity-0'"
            loading="lazy"
            @load="onHighResLoad(item.photo.photo.id!)"
          />

          <!-- Date badge -->
          <PhotoDateBadge
            :date="item.photo.photo.dateTaken"
            :approximate="item.photo.photo.dateApproximate"
            :year-only="item.photo.photo.yearOnly"
          />

          <!-- Hover overlay -->
          <div
            class="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-200"
          />

          <!-- Tagged persons count badge -->
          <div
            v-if="item.photo.taggedPersons.length > 1"
            class="absolute bottom-2 right-2 px-2 py-1 bg-black/70 rounded text-xs text-white/90 flex items-center gap-1"
          >
            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            {{ item.photo.taggedPersons.length }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
