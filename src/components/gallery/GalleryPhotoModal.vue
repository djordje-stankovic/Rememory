<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useGalleryView } from '../../composables/useGalleryView'
import { usePersonSelection } from '../../composables/usePersonSelection'
import { photoRepository } from '../../db/repositories/PhotoRepository'
import { formatDateForInput, parseDateInput } from '../../utils/dateUtils'
import { getDisplayName } from '../../types'

const {
  selectedPhoto,
  selectedPhotoIndex,
  familyPhotos,
  getPhotoFullUrl,
  closePhotoModal,
  nextPhoto,
  prevPhoto,
  canGoNext,
  canGoPrev,
  updatePhotoInList
} = useGalleryView()

const { selectPerson } = usePersonSelection()

// Local state
const imageUrl = ref<string | null>(null)
const isImageLoading = ref(true)
const showPeopleList = ref(false)
const hoveredPersonId = ref<number | null>(null)

// Date editing state
const isEditingDate = ref(false)
const editDateValue = ref('')
const editDateApproximate = ref(false)
const editYearOnly = ref(false)
const isSaving = ref(false)

// Details editing state
const isEditingDetails = ref(false)
const editLocation = ref('')
const editDescription = ref('')

// Zoom state
const zoomLevel = ref(1)
const imagePosition = ref({ x: 0, y: 0 })
const isDragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25

// Update image URL when photo changes
watch(selectedPhoto, (photo) => {
  if (photo) {
    isImageLoading.value = true
    // Get URL from cache (don't revoke - managed by composable)
    imageUrl.value = getPhotoFullUrl(photo.photo)

    // Reset zoom
    zoomLevel.value = 1
    imagePosition.value = { x: 0, y: 0 }

    // Reset editing states
    isEditingDate.value = false
    isEditingDetails.value = false

    // Reset people hover
    hoveredPersonId.value = null
    showPeopleList.value = false
  }
}, { immediate: true })

// Photo counter
const photoCounter = computed(() => {
  return `${selectedPhotoIndex.value + 1} / ${familyPhotos.value.length}`
})

// Start editing date
const startEditingDate = () => {
  if (!selectedPhoto.value) return

  const photo = selectedPhoto.value.photo
  editYearOnly.value = photo.yearOnly || false
  editDateApproximate.value = photo.dateApproximate || false

  if (photo.dateTaken) {
    if (photo.yearOnly) {
      editDateValue.value = new Date(photo.dateTaken).getFullYear().toString()
    } else {
      editDateValue.value = formatDateForInput(photo.dateTaken)
    }
  } else {
    editDateValue.value = ''
  }

  isEditingDate.value = true
}

// Cancel editing
const cancelEditingDate = () => {
  isEditingDate.value = false
}

// Save date
const saveDate = async () => {
  if (!selectedPhoto.value?.photo.id) return

  isSaving.value = true
  try {
    const dateTaken = editYearOnly.value
      ? parseDateInput(editDateValue.value, true)
      : parseDateInput(editDateValue.value)

    await photoRepository.update(selectedPhoto.value.photo.id, {
      dateTaken,
      dateApproximate: editDateApproximate.value,
      yearOnly: editYearOnly.value
    })

    // Update the photo in the list
    updatePhotoInList(selectedPhoto.value.photo.id, {
      dateTaken,
      dateApproximate: editDateApproximate.value,
      yearOnly: editYearOnly.value
    })

    isEditingDate.value = false
  } finally {
    isSaving.value = false
  }
}

// Start editing details
const startEditingDetails = () => {
  if (!selectedPhoto.value) return

  editLocation.value = selectedPhoto.value.photo.location || ''
  editDescription.value = selectedPhoto.value.photo.description || ''
  isEditingDetails.value = true
}

// Cancel editing details
const cancelEditingDetails = () => {
  isEditingDetails.value = false
}

// Save details
const saveDetails = async () => {
  if (!selectedPhoto.value?.photo.id) return

  isSaving.value = true
  try {
    const location = editLocation.value.trim() || undefined
    const description = editDescription.value.trim() || undefined

    await photoRepository.update(selectedPhoto.value.photo.id, {
      location,
      description
    })

    // Update local state
    selectedPhoto.value.photo.location = location
    selectedPhoto.value.photo.description = description

    isEditingDetails.value = false
  } finally {
    isSaving.value = false
  }
}

// Zoom functions
const zoomIn = () => {
  zoomLevel.value = Math.min(MAX_ZOOM, zoomLevel.value + ZOOM_STEP)
}

const zoomOut = () => {
  zoomLevel.value = Math.max(MIN_ZOOM, zoomLevel.value - ZOOM_STEP)
  if (zoomLevel.value <= 1) {
    imagePosition.value = { x: 0, y: 0 }
  }
}

const handleWheel = (e: WheelEvent) => {
  e.preventDefault()
  if (e.deltaY < 0) zoomIn()
  else zoomOut()
}

// Drag for panning when zoomed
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

// Handle person click - navigate to person
const handlePersonClick = (personId: number) => {
  closePhotoModal()
  selectPerson(personId)
}

// Handle backdrop click
const handleBackdropClick = (e: MouseEvent) => {
  if (e.target === e.currentTarget) {
    closePhotoModal()
  }
}

// Keyboard navigation
const handleKeydown = (e: KeyboardEvent) => {
  // Don't handle keyboard when editing
  if (isEditingDate.value) {
    if (e.key === 'Escape') {
      cancelEditingDate()
    }
    return
  }

  switch (e.key) {
    case 'Escape':
      closePhotoModal()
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
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
  // Don't revoke URL here - it's cached and managed by useGalleryView
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-black/80 backdrop-blur-md"
      @click="handleBackdropClick"
    >
      <!-- Close button -->
      <button
        @click="closePhotoModal"
        class="absolute top-4 right-4 z-20 p-2 text-white/60 hover:text-white transition-colors"
        title="Close (Esc)"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      <!-- Previous button -->
      <button
        v-if="canGoPrev"
        @click.stop="prevPhoto"
        class="absolute left-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
        title="Previous"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <!-- Next button -->
      <button
        v-if="canGoNext"
        @click.stop="nextPhoto"
        class="absolute right-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
        title="Next"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
        </svg>
      </button>

      <!-- Zoom controls -->
      <div class="absolute right-4 bottom-20 z-10 flex flex-col gap-1">
        <button
          @click.stop="zoomIn"
          :disabled="zoomLevel >= MAX_ZOOM"
          class="p-2 bg-white/10 hover:bg-white/20 text-white rounded transition-colors disabled:opacity-30"
          title="Zoom in (+)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
        </button>
        <button
          @click.stop="zoomOut"
          :disabled="zoomLevel <= MIN_ZOOM"
          class="p-2 bg-white/10 hover:bg-white/20 text-white rounded transition-colors disabled:opacity-30"
          title="Zoom out (-)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 12H4" />
          </svg>
        </button>
      </div>

      <!-- Photo counter -->
      <div class="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 px-3 py-1 bg-white/10 rounded-full">
        <span class="text-white/80 text-sm tabular-nums">{{ photoCounter }}</span>
      </div>

      <!-- Centered image with floating side panel -->
      <div
        v-if="selectedPhoto"
        class="relative flex items-center justify-center w-full h-full"
        @click.stop
      >
        <!-- Image + Panel wrapper -->
        <div class="flex items-stretch gap-5">
          <!-- Image container with zoom/pan (centered) -->
          <div
            class="relative flex-shrink-0"
            :class="{ 'cursor-grab': zoomLevel > 1, 'cursor-grabbing': isDragging }"
            @wheel="handleWheel"
            @mousedown="startDrag"
            @mousemove="onDrag"
            @mouseup="endDrag"
            @mouseleave="endDrag"
          >
            <div
              class="transition-transform duration-100"
              :style="{
                transform: `scale(${zoomLevel}) translate(${imagePosition.x / zoomLevel}px, ${imagePosition.y / zoomLevel}px)`
              }"
            >
              <!-- Inner wrapper that matches image size exactly -->
              <div class="relative inline-block">
                <!-- Loading spinner -->
                <div
                  v-if="isImageLoading"
                  class="absolute inset-0 flex items-center justify-center z-10"
                >
                  <svg class="w-8 h-8 text-white/60 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                  </svg>
                </div>

                <img
                  v-if="imageUrl"
                  :src="imageUrl"
                  :alt="selectedPhoto.photo.description || 'Photo'"
                  class="max-w-[70vw] max-h-[85vh] select-none block"
                  draggable="false"
                  @load="isImageLoading = false"
                />

                <!-- Face Rectangles (shown on person hover) -->
                <div
                  v-for="{ person, tag } in selectedPhoto.taggedPersons"
                  v-show="hoveredPersonId === person.id"
                  :key="tag.id"
                  class="absolute border-2 border-[var(--accent-bg)] bg-[var(--accent-bg)]/20 pointer-events-none z-20"
                  :style="{
                    left: `${tag.x}%`,
                    top: `${tag.y}%`,
                    width: `${tag.width}%`,
                    height: `${tag.height}%`
                  }"
                >
                  <!-- Name label -->
                  <div class="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-[var(--accent-bg)] text-white text-xs whitespace-nowrap rounded">
                    {{ getDisplayName(person) }}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right side floating panel (next to image) -->
          <div class="flex flex-col justify-between w-48 py-1 z-30">
          <!-- Top section: Date and Details -->
          <div class="flex flex-col gap-4 overflow-y-auto">
            <!-- Date -->
            <div class="drop-shadow-lg">
              <div v-if="!isEditingDate" class="flex items-center gap-2">
                <span class="text-white text-sm font-medium" style="text-shadow: 0 1px 3px rgba(0,0,0,0.8);">{{ selectedPhoto.displayDate }}</span>
                <button
                  @click.stop="startEditingDate"
                  class="p-1 text-white/60 hover:text-white transition-colors"
                  title="Edit date"
                >
                  <svg class="w-3.5 h-3.5 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
              </div>

              <!-- Date edit mode -->
              <div v-else class="space-y-2 p-3 bg-black/60 backdrop-blur-sm rounded-lg" @click.stop>
                <input
                  :type="editYearOnly ? 'number' : 'date'"
                  v-model="editDateValue"
                  :placeholder="editYearOnly ? 'e.g. 1987' : ''"
                  :min="editYearOnly ? 1800 : undefined"
                  :max="editYearOnly ? new Date().getFullYear() : undefined"
                  class="w-full px-2 py-1 text-sm bg-white/10 border border-white/20 rounded text-white placeholder-white/40 focus:outline-none focus:border-white/40"
                />
                <div class="flex flex-col gap-1 text-xs">
                  <label class="flex items-center gap-1.5 text-white/70 cursor-pointer">
                    <input type="checkbox" v-model="editDateApproximate" class="accent-[var(--accent-bg)] rounded w-3 h-3" />
                    Approximate
                  </label>
                  <label class="flex items-center gap-1.5 text-white/70 cursor-pointer">
                    <input type="checkbox" v-model="editYearOnly" class="accent-[var(--accent-bg)] rounded w-3 h-3" />
                    Year only
                  </label>
                </div>
                <div class="flex items-center gap-2">
                  <button @click.stop="saveDate" :disabled="isSaving" class="px-2 py-1 text-xs bg-[var(--accent-bg)] text-white rounded hover:opacity-90 disabled:opacity-50">
                    {{ isSaving ? 'Saving...' : 'Save' }}
                  </button>
                  <button @click.stop="cancelEditingDate" :disabled="isSaving" class="px-2 py-1 text-xs text-white/60 hover:text-white/90">
                    Cancel
                  </button>
                </div>
              </div>
            </div>

            <!-- Details section (Location & Description) -->
            <div v-if="!isEditingDetails">
              <!-- Has details -->
              <div v-if="selectedPhoto.photo.location || selectedPhoto.photo.description" class="flex flex-col gap-3">
                <!-- Location -->
                <div v-if="selectedPhoto.photo.location">
                  <div class="flex items-center gap-2 mb-1">
                    <span class="text-white/50 text-xs uppercase tracking-wider" style="text-shadow: 0 1px 2px rgba(0,0,0,0.8);">Location</span>
                    <button
                      @click.stop="startEditingDetails"
                      class="p-0.5 text-white/40 hover:text-white transition-colors"
                      title="Edit details"
                    >
                      <svg class="w-3 h-3 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                  </div>
                  <div class="text-white text-sm" style="text-shadow: 0 1px 3px rgba(0,0,0,0.8);">{{ selectedPhoto.photo.location }}</div>
                </div>

                <!-- Description -->
                <div v-if="selectedPhoto.photo.description">
                  <div class="flex items-center gap-2 mb-1">
                    <span class="text-white/50 text-xs uppercase tracking-wider" style="text-shadow: 0 1px 2px rgba(0,0,0,0.8);">Description</span>
                    <button
                      v-if="!selectedPhoto.photo.location"
                      @click.stop="startEditingDetails"
                      class="p-0.5 text-white/40 hover:text-white transition-colors"
                      title="Edit details"
                    >
                      <svg class="w-3 h-3 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                  </div>
                  <div class="text-white/90 text-sm leading-relaxed" style="text-shadow: 0 1px 3px rgba(0,0,0,0.8);">{{ selectedPhoto.photo.description }}</div>
                </div>
              </div>

              <!-- No details state -->
              <div v-else class="flex items-center gap-2">
                <span class="text-white/50 text-sm italic" style="text-shadow: 0 1px 2px rgba(0,0,0,0.8);">No Details</span>
                <button
                  @click.stop="startEditingDetails"
                  class="p-1 text-white/60 hover:text-white transition-colors"
                  title="Add details"
                >
                  <svg class="w-3.5 h-3.5 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
              </div>
            </div>

            <!-- Details edit mode -->
            <div v-else class="space-y-3 p-3 bg-black/60 backdrop-blur-sm rounded-lg" @click.stop>
              <div>
                <label class="text-white/50 text-xs uppercase tracking-wider mb-1 block">Location</label>
                <input
                  v-model="editLocation"
                  type="text"
                  placeholder="e.g. Paris, France"
                  class="w-full px-2 py-1 text-sm bg-white/10 border border-white/20 rounded text-white placeholder-white/40 focus:outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label class="text-white/50 text-xs uppercase tracking-wider mb-1 block">Description</label>
                <textarea
                  v-model="editDescription"
                  rows="3"
                  placeholder="Add a description..."
                  class="w-full px-2 py-1 text-sm bg-white/10 border border-white/20 rounded text-white placeholder-white/40 focus:outline-none focus:border-white/40 resize-none"
                />
              </div>
              <div class="flex items-center gap-2">
                <button @click.stop="saveDetails" :disabled="isSaving" class="px-2 py-1 text-xs bg-[var(--accent-bg)] text-white rounded hover:opacity-90 disabled:opacity-50">
                  {{ isSaving ? 'Saving...' : 'Save' }}
                </button>
                <button @click.stop="cancelEditingDetails" :disabled="isSaving" class="px-2 py-1 text-xs text-white/60 hover:text-white/90">
                  Cancel
                </button>
              </div>
            </div>
          </div>

          <!-- Bottom section: People tags (aligned with image bottom) -->
          <div v-if="selectedPhoto.taggedPersons.length > 0" class="relative flex-shrink-0 mt-4">
            <button
              @click.stop="showPeopleList = !showPeopleList"
              class="flex items-center gap-2 text-white/80 hover:text-white transition-colors"
              style="text-shadow: 0 1px 3px rgba(0,0,0,0.8);"
            >
              <svg class="w-4 h-4 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              <span class="text-sm">{{ selectedPhoto.taggedPersons.length }} {{ selectedPhoto.taggedPersons.length === 1 ? 'person' : 'people' }}</span>
              <svg
                class="w-4 h-4 transition-transform drop-shadow"
                :class="showPeopleList ? '' : 'rotate-180'"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
              </svg>
            </button>

            <!-- People list dropdown (opens upward) -->
            <div
              v-show="showPeopleList"
              class="absolute bottom-full left-0 mb-2 p-2 bg-black/80 backdrop-blur-sm border border-white/10 rounded-lg min-w-[180px]"
            >
              <div class="text-xs text-white/50 mb-2 uppercase tracking-wider px-2">People in this photo</div>
              <div class="space-y-1 max-h-48 overflow-y-auto">
                <button
                  v-for="{ person } in selectedPhoto.taggedPersons"
                  :key="person.id"
                  @click.stop="handlePersonClick(person.id!)"
                  @mouseenter="hoveredPersonId = person.id!"
                  @mouseleave="hoveredPersonId = null"
                  class="w-full text-left px-3 py-1.5 text-sm text-white/80 hover:text-white rounded transition-colors"
                  :class="hoveredPersonId === person.id ? 'bg-[var(--accent-bg)]/20 text-white' : 'hover:bg-white/10'"
                >
                  {{ getDisplayName(person) }}
                </button>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
