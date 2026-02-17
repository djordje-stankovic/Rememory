<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { personRepository } from '../../db/repositories/PersonRepository'
import { tagRepository } from '../../db/repositories/TagRepository'
import { usePersonSelection } from '../../composables/usePersonSelection'
import { useFamilyTree } from '../../composables/useFamilyTree'
import PhotoDateBadge from './PhotoDateBadge.vue'
import type { Person, Photo, Tag } from '../../types'
import { getDisplayName } from '../../types'

const props = defineProps<{
  person: Person
  photos: Photo[]
  initialIndex: number
}>()

const emit = defineEmits<{
  close: []
}>()

const { selectPerson } = usePersonSelection()
const { getFamilyNameById } = useFamilyTree()

// State
const selectedIndex = ref(props.initialIndex)
const zoomLevel = ref(1)
const hoveredPersonId = ref<number | null>(null)
const imagePosition = ref({ x: 0, y: 0 })
const isDragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })
const personNames = ref<Map<number, string>>(new Map())
const allTags = ref<Tag[]>([])
const isLegendExpanded = ref(false)
const showFaceTags = ref(true)

// Constants
const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25

// Computed
const currentPhoto = computed(() => props.photos[selectedIndex.value])

const currentPhotoTags = computed(() => {
  if (!currentPhoto.value?.id) return []
  return allTags.value.filter(t => t.photoId === currentPhoto.value.id)
})

const uniqueTaggedPersonIds = computed(() => {
  const ids = new Set<number>()
  currentPhotoTags.value.forEach(tag => ids.add(tag.personId))
  return Array.from(ids)
})

const photoUrl = computed(() => {
  if (!currentPhoto.value) return null
  return URL.createObjectURL(currentPhoto.value.imageBlob)
})

const formatLifespan = computed(() => {
  const parts = []
  if (props.person.birthDate) {
    const year = new Date(props.person.birthDate).getFullYear()
    parts.push(`b. ${year}`)
  }
  if (props.person.deathDate) {
    const year = new Date(props.person.deathDate).getFullYear()
    parts.push(`d. ${year}`)
  }
  return parts.join(' — ')
})

// Navigation
const canGoNext = computed(() => selectedIndex.value < props.photos.length - 1)
const canGoPrev = computed(() => selectedIndex.value > 0)

const nextPhoto = () => {
  if (canGoNext.value) {
    selectedIndex.value++
  }
}

const prevPhoto = () => {
  if (canGoPrev.value) {
    selectedIndex.value--
  }
}

// Reset zoom and position when photo changes
watch(selectedIndex, () => {
  zoomLevel.value = 1
  imagePosition.value = { x: 0, y: 0 }
})

// Zoom functions
const zoomIn = () => {
  zoomLevel.value = Math.min(MAX_ZOOM, zoomLevel.value + ZOOM_STEP)
}

const zoomOut = () => {
  zoomLevel.value = Math.max(MIN_ZOOM, zoomLevel.value - ZOOM_STEP)
  // Reset position if zooming out to 1 or below
  if (zoomLevel.value <= 1) {
    imagePosition.value = { x: 0, y: 0 }
  }
}

const handleWheel = (e: WheelEvent) => {
  e.preventDefault()
  if (e.deltaY < 0) zoomIn()
  else zoomOut()
}

// Drag functionality for panning when zoomed
const startDrag = (e: MouseEvent) => {
  if (zoomLevel.value <= 1) return
  isDragging.value = true
  dragStart.value = {
    x: e.clientX - imagePosition.value.x,
    y: e.clientY - imagePosition.value.y
  }
}

const onDrag = (e: MouseEvent) => {
  if (!isDragging.value) return
  imagePosition.value = {
    x: e.clientX - dragStart.value.x,
    y: e.clientY - dragStart.value.y
  }
}

const endDrag = () => {
  isDragging.value = false
}

// Get photo thumbnail URL
const getPhotoUrl = (photo: Photo) => {
  return URL.createObjectURL(photo.thumbnailBlob || photo.imageBlob)
}

// Get person name by ID
const getPersonName = (personId: number): string => {
  // If this is the main person being viewed
  if (personId === props.person.id) {
    return getDisplayName(props.person)
  }
  return personNames.value.get(personId) || 'Loading...'
}

// Load all tags for all photos and person names
const loadAllTagsAndNames = async () => {
  // Load all tags for all photos
  const tagPromises = props.photos.map(photo =>
    photo.id ? tagRepository.getByPhotoId(photo.id) : Promise.resolve([])
  )
  const tagArrays = await Promise.all(tagPromises)
  allTags.value = tagArrays.flat()

  // Get unique person IDs and load their names
  const uniqueIds = new Set<number>()
  allTags.value.forEach(tag => {
    if (tag.personId !== props.person.id) {
      uniqueIds.add(tag.personId)
    }
  })

  for (const id of uniqueIds) {
    const person = await personRepository.getById(id)
    if (person) {
      personNames.value.set(id, getDisplayName(person))
    }
  }
}

// Select person and close gallery
const selectPersonAndClose = (personId: number) => {
  emit('close')
  selectPerson(personId)
}

// Select photo from grid
const selectPhoto = (index: number) => {
  selectedIndex.value = index
}

// Keyboard navigation
const handleKeydown = (e: KeyboardEvent) => {
  switch (e.key) {
    case 'Escape':
      emit('close')
      break
    case 'ArrowRight':
      nextPhoto()
      break
    case 'ArrowLeft':
      prevPhoto()
      break
    case '+':
    case '=':
      zoomIn()
      break
    case '-':
      zoomOut()
      break
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  document.body.style.overflow = 'hidden'
  loadAllTagsAndNames()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[1200] flex">
      <!-- Left Side: Panel with Person Info + Photo Grid (matches PersonDetailPanel style) -->
      <div class="w-80 h-full bg-theme-secondary border-r border-theme flex flex-col">
        <!-- Header (same as PersonDetailPanel) -->
        <header class="flex-shrink-0 p-4 border-b border-theme">
          <h2 class="text-xl font-serif font-semibold text-theme-primary">
            {{ getDisplayName(person) }}
          </h2>
          <p v-if="formatLifespan" class="text-xs text-theme-muted uppercase tracking-wider mt-1">
            {{ formatLifespan }}
          </p>
          <p v-if="person.birthPlace" class="text-xs text-theme-muted mt-0.5">
            {{ person.birthPlace }}
          </p>
          <p v-if="getFamilyNameById(person.familyId)" class="text-xs text-[var(--accent-bg)] mt-0.5">
            Family: {{ getFamilyNameById(person.familyId) }}
          </p>
        </header>

        <!-- Photo Grid -->
        <div class="flex-1 overflow-y-auto p-4">
          <div class="text-sm font-medium text-theme-primary mb-3">
            Pictures
            <span class="text-theme-muted font-normal">({{ photos.length }})</span>
          </div>
          <div class="grid grid-cols-3 gap-1">
            <div
              v-for="(photo, index) in photos"
              :key="photo.id"
              @click="selectPhoto(index)"
              class="aspect-square cursor-pointer overflow-hidden border transition-all relative"
              :class="[
                index === selectedIndex
                  ? 'border-2 border-[var(--accent-bg)]'
                  : 'border-theme hover:opacity-80'
              ]"
            >
              <img
                :src="getPhotoUrl(photo)"
                :alt="photo.description || 'Photo'"
                class="w-full h-full object-cover"
              />
              <PhotoDateBadge
                :date="photo.dateTaken"
                :approximate="photo.dateApproximate"
                :year-only="photo.yearOnly"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Right Side: Photo Viewer (dark background) -->
      <div class="flex-1 h-full bg-black/95 relative flex items-center justify-center">
        <!-- Floating Close Button -->
        <button
          @click="emit('close')"
          class="absolute top-4 right-4 z-20 p-2 text-white/60 hover:text-white transition-colors"
          title="Close (Esc)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <!-- Floating Navigation: Previous -->
        <button
          v-if="canGoPrev"
          @click="prevPhoto"
          class="absolute left-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          title="Previous (←)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <!-- Floating Navigation: Next -->
        <button
          v-if="canGoNext"
          @click="nextPhoto"
          class="absolute right-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          title="Next (→)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
          </svg>
        </button>

        <!-- Floating Controls (right side) -->
        <div class="absolute right-4 bottom-4 z-10 flex flex-col gap-1">
          <!-- Toggle face tags -->
          <button
            v-if="currentPhotoTags.length > 0"
            @click="showFaceTags = !showFaceTags"
            class="p-2 bg-white/10 hover:bg-white/20 text-white rounded transition-colors"
            :class="showFaceTags ? 'text-white' : 'text-white/50'"
            :title="showFaceTags ? 'Sakrij tagove' : 'Prikaži tagove'"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          </button>
          <!-- Zoom in -->
          <button
            @click="zoomIn"
            :disabled="zoomLevel >= MAX_ZOOM"
            class="p-2 bg-white/10 hover:bg-white/20 text-white rounded transition-colors disabled:opacity-30"
            title="Zoom in (+)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <!-- Zoom out -->
          <button
            @click="zoomOut"
            :disabled="zoomLevel <= MIN_ZOOM"
            class="p-2 bg-white/10 hover:bg-white/20 text-white rounded transition-colors disabled:opacity-30"
            title="Zoom out (-)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 12H4" />
            </svg>
          </button>
        </div>

        <!-- Photo Counter (floating) -->
        <div class="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 px-3 py-1 bg-white/10 rounded-full">
          <span class="text-white/80 text-sm tabular-nums">
            {{ selectedIndex + 1 }} / {{ photos.length }}
          </span>
        </div>

        <!-- Photo with Face Rectangles -->
        <div
          class="relative max-w-full max-h-full"
          :class="{ 'cursor-grab': zoomLevel > 1, 'cursor-grabbing': isDragging }"
          @wheel="handleWheel"
          @mousedown="startDrag"
          @mousemove="onDrag"
          @mouseup="endDrag"
          @mouseleave="endDrag"
        >
          <div
            class="relative transition-transform duration-100"
            :style="{
              transform: `scale(${zoomLevel}) translate(${imagePosition.x / zoomLevel}px, ${imagePosition.y / zoomLevel}px)`
            }"
          >
            <img
              v-if="photoUrl"
              :src="photoUrl"
              :alt="currentPhoto?.description || 'Photo'"
              class="max-w-full max-h-[calc(100vh-80px)] select-none"
              draggable="false"
            />

            <!-- Invisible hover areas for face tags (only name shows on hover) -->
            <template v-if="showFaceTags">
              <div
                v-for="tag in currentPhotoTags"
                :key="tag.id"
                class="absolute cursor-pointer"
                :style="{
                  left: `${tag.x}%`,
                  top: `${tag.y}%`,
                  width: `${tag.width}%`,
                  height: `${tag.height}%`
                }"
                @mouseenter="hoveredPersonId = tag.personId"
                @mouseleave="hoveredPersonId = null"
                @click.stop="selectPersonAndClose(tag.personId)"
              >
                <!-- Name label (only visible on hover) -->
                <div
                  v-show="hoveredPersonId === tag.personId"
                  class="absolute left-0 right-0 -bottom-6 flex justify-center"
                >
                  <span class="px-2 py-0.5 text-xs font-medium bg-black/80 text-white rounded whitespace-nowrap shadow-lg">
                    {{ getPersonName(tag.personId) }}
                  </span>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- People Legend (expandable, floating bottom left) -->
        <div
          v-if="currentPhotoTags.length > 0"
          class="absolute bottom-4 left-4 z-10"
        >
          <!-- Expanded Legend -->
          <div
            v-show="isLegendExpanded"
            class="mb-2 bg-black/90 border border-white/10 rounded p-3 max-w-xs transform transition-all duration-200 origin-bottom"
          >
            <div class="text-xs text-white/50 mb-2 uppercase tracking-wider">People in this photo</div>
            <div class="space-y-1">
              <div
                v-for="personId in uniqueTaggedPersonIds"
                :key="personId"
                class="text-sm text-white/80 py-1 px-2 rounded cursor-pointer transition-colors"
                :class="hoveredPersonId === personId ? 'bg-[var(--accent-bg)]/20 text-white' : 'hover:text-white hover:bg-white/10'"
                @mouseenter="hoveredPersonId = personId"
                @mouseleave="hoveredPersonId = null"
                @click="selectPersonAndClose(personId)"
              >
                {{ getPersonName(personId) }}
              </div>
            </div>
          </div>

          <!-- Toggle Button (person icon with count) -->
          <button
            @click="isLegendExpanded = !isLegendExpanded"
            class="flex items-center gap-2 px-3 py-2 bg-black/80 hover:bg-black/90 border border-white/10 rounded transition-colors"
            :class="isLegendExpanded ? 'text-white' : 'text-white/60 hover:text-white'"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <span class="text-sm">{{ uniqueTaggedPersonIds.length }}</span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="w-4 h-4 transition-transform"
              :class="isLegendExpanded ? 'rotate-180' : ''"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
