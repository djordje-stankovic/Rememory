<script setup lang="ts">
import { ref, computed, nextTick, watch, onUnmounted } from 'vue'
import type { Person, Family } from '../../types'
import type { ContributeFormData, ManualTag, FaceWithSuggestion } from '../../composables/useContributeImage'
import { getDisplayName } from '../../types'
import { tagRepository } from '../../db/repositories/TagRepository'
import { normalizeSerbian } from '../../composables/useSmartSearch'
import { useAuth } from '../../composables/useAuth'

const { accessibleFamilyIds } = useAuth()

// Check if a person is on the "current tree" (via treePersonIds from relationship expansion)
// or falls back to accessible families when no tree context exists
const isOnCurrentTree = (person: Person): boolean => {
  // If we have tree context (initialPersonId was set), use expanded tree members
  if (props.treePersonIds.size > 0) {
    return person.id != null && props.treePersonIds.has(person.id)
  }
  // Fallback: all accessible families count as "your trees"
  return person.familyId != null && new Set(accessibleFamilyIds.value).has(person.familyId)
}

const props = defineProps<{
  previewUrl: string
  detectedFaces: FaceWithSuggestion[]
  faceAssignments: Map<number, number | null>
  manualTags: ManualTag[]
  formData: ContributeFormData
  persons: Person[]
  families: Family[]
  derivedFamilies: Family[]
  treePersonIds: Set<number>
  placeholder: string
  isSubmitting: boolean
  error: string | null
  hasAnchor: boolean
}>()

const emit = defineEmits<{
  'update:formData': [data: ContributeFormData]
  'update:faceAssignment': [faceIndex: number, personId: number | null]
  'addManualTag': [personId: number, boundingBox?: ManualTag['boundingBox']]
  'removeManualTag': [personId: number]
  'removeFace': [faceIndex: number]
  'rotate': [direction: 'left' | 'right']
  changeImage: []
  save: []
  cancel: []
}>()

// Manual tag state
const manualTagMode = ref<'none' | 'drawing' | 'selectPerson' | 'selectPersonNoFace'>('none')
const manualTagSearch = ref('')

// Face assignment search state
const activeFaceSearchIndex = ref<number | null>(null)
const faceSearchQuery = ref('')
const faceSearchInputs = ref<HTMLInputElement[]>([])
const dropdownStyle = ref<Record<string, string>>({})

// Drawing state
const imageContainer = ref<HTMLDivElement | null>(null)
const isDrawing = ref(false)
const drawStart = ref({ x: 0, y: 0 })
const drawEnd = ref({ x: 0, y: 0 })
const drawnBox = ref<ManualTag['boundingBox'] | null>(null)

// Update form data helper
const updateFormData = (key: keyof ContributeFormData, value: any) => {
  emit('update:formData', { ...props.formData, [key]: value })
}

// Grouped search: same tree first, other trees second
interface GroupedResults {
  sameTree: Person[]
  otherTrees: Person[]
}

const groupByTree = (matched: Person[], limit: number): GroupedResults => {
  const sameTree: Person[] = []
  const otherTrees: Person[] = []

  for (const p of matched) {
    if (isOnCurrentTree(p)) {
      sameTree.push(p)
    } else {
      otherTrees.push(p)
    }
  }

  const sameSlice = sameTree.slice(0, limit)
  return {
    sameTree: sameSlice,
    otherTrees: otherTrees.slice(0, limit - sameSlice.length),
  }
}

// Filter persons for manual tag search
const filteredPersonsForManualTag = computed(() => {
  const search = normalizeSerbian(manualTagSearch.value.toLowerCase())
  const alreadyTagged = new Set([
    ...Array.from(props.faceAssignments.values()).filter(id => id !== null),
    ...props.manualTags.map(t => t.personId)
  ])

  const matched = props.persons
    .filter(p => !alreadyTagged.has(p.id!))
    .filter(p => !search || normalizeSerbian(getDisplayName(p).toLowerCase()).includes(search))

  return groupByTree(matched, 10)
})

// Filter persons for face assignment search (lazy loading)
const filteredPersonsForFace = computed((): GroupedResults => {
  if (activeFaceSearchIndex.value === null) return { sameTree: [], otherTrees: [] }

  const search = normalizeSerbian(faceSearchQuery.value.toLowerCase())
  if (!search) return { sameTree: [], otherTrees: [] }

  const matched = props.persons
    .filter(p => normalizeSerbian(getDisplayName(p).toLowerCase()).includes(search))

  return groupByTree(matched, 8)
})

// Flat list of all results for thumbnail loading
const allFilteredPersons = computed(() => [
  ...filteredPersonsForFace.value.sameTree,
  ...filteredPersonsForFace.value.otherTrees,
  ...filteredPersonsForManualTag.value.sameTree,
  ...filteredPersonsForManualTag.value.otherTrees,
])

// Open face person search
const openFaceSearch = async (index: number) => {
  activeFaceSearchIndex.value = index
  faceSearchQuery.value = ''
  await nextTick()
  const input = faceSearchInputs.value[index]
  if (input) {
    input.focus()
    const rect = input.getBoundingClientRect()
    dropdownStyle.value = {
      position: 'fixed',
      top: `${rect.bottom + 4}px`,
      left: `${rect.left}px`,
      width: '256px',
      zIndex: '9999'
    }
  }
}

// Close face person search
const closeFaceSearch = () => {
  activeFaceSearchIndex.value = null
  faceSearchQuery.value = ''
}

// Handle blur with delay (allows clicking dropdown items)
const handleFaceSearchBlur = () => {
  setTimeout(() => {
    closeFaceSearch()
  }, 150)
}

// Select person for face
const selectPersonForFace = (faceIndex: number, personId: number | null) => {
  emit('update:faceAssignment', faceIndex, personId)
  closeFaceSearch()
}

// Clear assignment for face
const clearFaceAssignment = (faceIndex: number) => {
  emit('update:faceAssignment', faceIndex, null)
}

// Get person by ID
const getPersonById = (id: number) => props.persons.find(p => p.id === id)

// Get family name by ID
const getFamilyName = (familyId: number | undefined) => {
  if (!familyId) return null
  return props.families.find(f => f.id === familyId)?.name || null
}

// Get person origin/location info
const getPersonOrigin = (person: Person) => {
  return person.birthPlace || person.residenceLocation || null
}

// Lazy-loaded person thumbnails
const personThumbnails = ref<Map<number, string>>(new Map())
const loadingThumbnails = ref<Set<number>>(new Set())

// Load thumbnail for a person lazily
const loadPersonThumbnail = async (person: Person) => {
  if (!person.id || !person.profilePictureTagId) return
  if (personThumbnails.value.has(person.id) || loadingThumbnails.value.has(person.id)) return

  loadingThumbnails.value.add(person.id)
  try {
    const tag = await tagRepository.getById(person.profilePictureTagId)
    if (tag?.croppedFaceBlob) {
      const url = URL.createObjectURL(tag.croppedFaceBlob)
      personThumbnails.value.set(person.id, url)
    }
  } catch (e) {
    console.error('Failed to load thumbnail:', e)
  } finally {
    loadingThumbnails.value.delete(person.id)
  }
}

// Load thumbnails for filtered persons when search results change
watch(allFilteredPersons, (people) => {
  for (const person of people) {
    if (person.profilePictureTagId) {
      loadPersonThumbnail(person)
    }
  }
}, { immediate: true })

// Cleanup blob URLs on unmount
onUnmounted(() => {
  for (const url of personThumbnails.value.values()) {
    URL.revokeObjectURL(url)
  }
})

// Start drawing face region
const startDrawFaceRegion = () => {
  manualTagMode.value = 'drawing'
  drawnBox.value = null
}

// Start tagging without face
const startTagNoFace = () => {
  manualTagMode.value = 'selectPersonNoFace'
  manualTagSearch.value = ''
}

// Cancel manual tag mode
const cancelManualTag = () => {
  manualTagMode.value = 'none'
  manualTagSearch.value = ''
  drawnBox.value = null
  isDrawing.value = false
}

// Drawing handlers
const getRelativePosition = (e: MouseEvent | TouchEvent) => {
  if (!imageContainer.value) return { x: 0, y: 0 }

  const rect = imageContainer.value.getBoundingClientRect()
  const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
  const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY

  // Calculate percentage position
  const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
  const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))

  return { x, y }
}

const handleDrawStart = (e: MouseEvent | TouchEvent) => {
  if (manualTagMode.value !== 'drawing') return
  e.preventDefault()

  isDrawing.value = true
  const pos = getRelativePosition(e)
  drawStart.value = pos
  drawEnd.value = pos
}

const handleDrawMove = (e: MouseEvent | TouchEvent) => {
  if (!isDrawing.value) return
  e.preventDefault()

  drawEnd.value = getRelativePosition(e)
}

const handleDrawEnd = () => {
  if (!isDrawing.value) return
  isDrawing.value = false

  // Calculate bounding box
  const x = Math.min(drawStart.value.x, drawEnd.value.x)
  const y = Math.min(drawStart.value.y, drawEnd.value.y)
  const width = Math.abs(drawEnd.value.x - drawStart.value.x)
  const height = Math.abs(drawEnd.value.y - drawStart.value.y)

  // Only accept if box is large enough
  if (width > 3 && height > 3) {
    drawnBox.value = { x, y, width, height }
    manualTagMode.value = 'selectPerson'
    manualTagSearch.value = ''
  }
}

// Current drawing rectangle style
const drawingRectStyle = computed(() => {
  if (!isDrawing.value && !drawnBox.value) return null

  const box = drawnBox.value || {
    x: Math.min(drawStart.value.x, drawEnd.value.x),
    y: Math.min(drawStart.value.y, drawEnd.value.y),
    width: Math.abs(drawEnd.value.x - drawStart.value.x),
    height: Math.abs(drawEnd.value.y - drawStart.value.y),
  }

  return {
    left: `${box.x}%`,
    top: `${box.y}%`,
    width: `${box.width}%`,
    height: `${box.height}%`,
  }
})

// Handle adding manual tag with bounding box
const handleAddManualTagWithBox = (personId: number) => {
  emit('addManualTag', personId, drawnBox.value || undefined)
  cancelManualTag()
}

// Handle adding manual tag without bounding box
const handleAddManualTagNoBox = (personId: number) => {
  emit('addManualTag', personId, undefined)
  cancelManualTag()
}
</script>

<template>
  <div class="flex flex-col lg:flex-row h-full overflow-hidden">
    <!-- Image preview (50%) -->
    <div class="lg:w-1/2 h-64 lg:h-full flex-shrink-0 bg-theme-tertiary flex flex-col items-center justify-center p-4 border-b lg:border-b-0 lg:border-r border-theme relative">
      <!-- Image with drawing overlay -->
      <div
        ref="imageContainer"
        class="relative max-w-full max-h-[calc(100%-3rem)] flex items-center justify-center"
        :class="manualTagMode === 'drawing' ? 'cursor-crosshair' : ''"
        @mousedown="handleDrawStart"
        @mousemove="handleDrawMove"
        @mouseup="handleDrawEnd"
        @mouseleave="handleDrawEnd"
        @touchstart="handleDrawStart"
        @touchmove="handleDrawMove"
        @touchend="handleDrawEnd"
      >
        <img
          :src="previewUrl"
          alt="Preview"
          class="max-w-full max-h-full object-contain rounded-lg select-none"
          draggable="false"
        />

        <!-- Drawing rectangle overlay -->
        <div
          v-if="(isDrawing || drawnBox) && drawingRectStyle"
          class="absolute border-2 border-dashed pointer-events-none rounded"
          :class="drawnBox ? 'border-green-500 bg-green-500/20' : 'border-blue-500 bg-blue-500/20'"
          :style="drawingRectStyle"
        />

        <!-- Detected face boxes -->
        <div
          v-for="(face, index) in detectedFaces"
          :key="'detected-' + index"
          class="absolute border-2 pointer-events-none rounded"
          :class="faceAssignments.get(index) ? 'border-green-500' : 'border-blue-400 border-dashed'"
          :style="{
            left: `${face.boundingBox.x}%`,
            top: `${face.boundingBox.y}%`,
            width: `${face.boundingBox.width}%`,
            height: `${face.boundingBox.height}%`,
          }"
        >
          <span
            v-if="faceAssignments.get(index)"
            class="absolute -bottom-5 left-0 text-xs text-white bg-green-600 px-1 rounded whitespace-nowrap"
          >
            {{ getPersonById(faceAssignments.get(index)!) ? getDisplayName(getPersonById(faceAssignments.get(index)!)!) : '' }}
          </span>
          <span
            v-else
            class="absolute -bottom-5 left-0 text-xs text-blue-600 bg-blue-100 dark:text-blue-300 dark:bg-blue-900 px-1 rounded whitespace-nowrap"
          >
            ?
          </span>
        </div>

        <!-- Existing manual tag boxes -->
        <div
          v-for="tag in manualTags.filter(t => t.boundingBox)"
          :key="'manual-' + tag.personId"
          class="absolute border-2 border-amber-500 bg-amber-500/10 pointer-events-none rounded"
          :style="{
            left: `${tag.boundingBox!.x}%`,
            top: `${tag.boundingBox!.y}%`,
            width: `${tag.boundingBox!.width}%`,
            height: `${tag.boundingBox!.height}%`,
          }"
        >
          <span class="absolute -bottom-5 left-0 text-xs text-white bg-amber-600 px-1 rounded whitespace-nowrap">
            {{ getPersonById(tag.personId) ? getDisplayName(getPersonById(tag.personId)!) : '' }}
          </span>
        </div>

        <!-- Drawing mode hint -->
        <div
          v-if="manualTagMode === 'drawing' && !isDrawing && !drawnBox"
          class="absolute inset-0 flex items-center justify-center bg-black/30 rounded-lg"
        >
          <span class="text-white text-sm font-medium px-4 py-2 bg-black/50 rounded-lg">
            Draw a rectangle around the face
          </span>
        </div>
      </div>

      <!-- Image controls -->
      <div v-if="manualTagMode === 'none'" class="mt-3 flex items-center gap-2">
        <!-- Rotate left -->
        <button
          @click="emit('rotate', 'left')"
          class="p-1.5 text-theme-muted hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors rounded-full"
          title="Rotate left"
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
          </svg>
        </button>

        <!-- Rotate right -->
        <button
          @click="emit('rotate', 'right')"
          class="p-1.5 text-theme-muted hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors rounded-full"
          title="Rotate right"
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 10h-10a8 8 0 00-8 8v2M21 10l-6 6m6-6l-6-6" />
          </svg>
        </button>

        <!-- Change image -->
        <button
          @click="emit('changeImage')"
          class="px-3 py-1.5 text-xs text-theme-muted hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors rounded-full"
        >
          Change image
        </button>
      </div>

      <!-- Cancel drawing button -->
      <button
        v-if="manualTagMode === 'drawing'"
        @click="cancelManualTag"
        class="mt-3 px-3 py-1.5 text-xs text-theme-muted hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors rounded-full"
      >
        Cancel drawing
      </button>
    </div>

    <!-- Form (50%) -->
    <div class="lg:w-1/2 flex-1 overflow-y-auto p-6">
      <!-- Error message -->
      <div v-if="error" class="mb-4 p-3 bg-red-500/10 border border-red-500/30 text-red-400 text-sm rounded-lg">
        {{ error }}
      </div>

      <!-- Anchor requirement hint -->
      <div v-if="!hasAnchor" class="mb-4 p-3 bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-sm rounded-lg">
        Tag at least one person or add a location to save this photo.
      </div>

      <!-- Face assignments section -->
      <div v-if="detectedFaces.length > 0" class="mb-6 overflow-visible">
        <h3 class="text-sm font-medium text-theme-primary mb-3 flex items-center gap-2">
          Detektovana lica
          <span
            v-if="detectedFaces.some(f => f.recognitionStatus === 'processing')"
            class="text-xs text-theme-muted font-normal"
          >
            (prepoznavanje...)
          </span>
        </h3>

        <div class="grid grid-cols-2 gap-1.5 overflow-visible">
          <div
            v-for="(face, index) in detectedFaces"
            :key="index"
            class="flex items-center gap-2 p-1.5 border border-theme rounded-lg bg-theme-tertiary/30"
          >
            <!-- Face thumbnail with recognition status indicator -->
            <div class="relative flex-shrink-0">
              <img
                :src="face.croppedFaceDataUrl"
                alt="Detected face"
                class="w-10 h-10 object-cover rounded"
              />
              <!-- Recognition status indicator -->
              <div
                v-if="face.recognitionStatus === 'processing'"
                class="absolute inset-0 bg-black/40 flex items-center justify-center rounded"
              >
                <svg class="w-4 h-4 text-white animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              </div>
              <!-- High confidence match indicator -->
              <div
                v-else-if="face.suggestedConfidence && face.suggestedConfidence >= 0.7"
                class="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border border-white"
                :title="`${Math.round(face.suggestedConfidence * 100)}% match`"
              ></div>
            </div>

            <!-- Person display/selector -->
            <div class="flex-1 min-w-0">
              <!-- If person is assigned, show name with clear button -->
              <div
                v-if="faceAssignments.get(index)"
                class="flex items-center gap-1"
              >
                <div class="flex-1 min-w-0">
                  <span class="text-sm text-theme-primary truncate block">
                    {{ getPersonById(faceAssignments.get(index)!) ? getDisplayName(getPersonById(faceAssignments.get(index)!)!) : '' }}
                  </span>
                  <!-- Show confidence if this was auto-assigned -->
                  <span
                    v-if="face.suggestedConfidence && face.suggestedPersonId === faceAssignments.get(index)"
                    class="text-xs text-green-500"
                  >
                    {{ Math.round(face.suggestedConfidence * 100) }}% match
                  </span>
                </div>
                <button
                  @click="clearFaceAssignment(index)"
                  class="flex-shrink-0 p-0.5 text-theme-muted hover:text-theme-primary"
                  title="Clear"
                >
                  <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- If not assigned, show search input or button -->
              <div v-else class="flex items-center gap-1">
                <!-- Show processing status -->
                <span v-if="face.recognitionStatus === 'processing'" class="text-xs text-theme-muted">
                  Prepoznavanje...
                </span>

                <!-- Active search for this face -->
                <div v-else-if="activeFaceSearchIndex === index" class="relative flex-1">
                  <input
                    :ref="(el: any) => { if (el) faceSearchInputs[index] = el }"
                    v-model="faceSearchQuery"
                    type="text"
                    placeholder="Search..."
                    class="w-full px-2 py-0.5 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:border-theme-strong rounded"
                    @keydown.escape="closeFaceSearch"
                    @blur="handleFaceSearchBlur"
                  />
                  <!-- Dropdown results (fixed position to escape overflow) -->
                  <div
                    v-if="faceSearchQuery && (filteredPersonsForFace.sameTree.length > 0 || filteredPersonsForFace.otherTrees.length > 0)"
                    class="bg-theme-secondary border border-theme rounded-lg shadow-xl max-h-56 overflow-y-auto"
                    :style="dropdownStyle"
                  >
                    <!-- Same tree group -->
                    <template v-if="filteredPersonsForFace.sameTree.length > 0">
                      <div class="px-2 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                        Same tree
                      </div>
                      <button
                        v-for="person in filteredPersonsForFace.sameTree"
                        :key="person.id"
                        @mousedown.prevent="selectPersonForFace(index, person.id!)"
                        class="w-full px-2 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
                      >
                        <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                          <img
                            v-if="personThumbnails.get(person.id!)"
                            :src="personThumbnails.get(person.id!)"
                            class="w-full h-full object-cover"
                          />
                          <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                          </div>
                        </div>
                        <div class="flex-1 min-w-0">
                          <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                          <div class="text-xs text-theme-muted truncate">
                            <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                            <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                            <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                          </div>
                        </div>
                      </button>
                    </template>

                    <!-- Other trees group -->
                    <template v-if="filteredPersonsForFace.otherTrees.length > 0">
                      <div class="px-2 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                        Other trees
                      </div>
                      <button
                        v-for="person in filteredPersonsForFace.otherTrees"
                        :key="person.id"
                        @mousedown.prevent="selectPersonForFace(index, person.id!)"
                        class="w-full px-2 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
                      >
                        <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                          <img
                            v-if="personThumbnails.get(person.id!)"
                            :src="personThumbnails.get(person.id!)"
                            class="w-full h-full object-cover"
                          />
                          <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                          </div>
                        </div>
                        <div class="flex-1 min-w-0">
                          <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                          <div class="text-xs text-theme-muted truncate">
                            <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                            <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                            <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                          </div>
                        </div>
                      </button>
                    </template>
                  </div>
                  <!-- No results -->
                  <div
                    v-else-if="faceSearchQuery && filteredPersonsForFace.sameTree.length === 0 && filteredPersonsForFace.otherTrees.length === 0"
                    class="bg-theme-secondary border border-theme rounded-lg shadow-xl px-3 py-2 text-sm text-theme-muted"
                    :style="dropdownStyle"
                  >
                    No matches found
                  </div>
                </div>

                <!-- Click to search button -->
                <button
                  v-else
                  @click="openFaceSearch(index)"
                  class="text-xs text-theme-muted hover:text-theme-primary transition-colors"
                >
                  Ko je ovo?
                </button>

                <!-- Skip/remove this face button -->
                <button
                  @click="emit('removeFace', index)"
                  class="flex-shrink-0 p-0.5 text-theme-muted hover:text-red-400 transition-colors"
                  title="Preskoči ovo lice"
                >
                  <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Manual person tags section -->
      <div class="mb-6">
        <h3 class="text-sm font-medium text-theme-primary mb-3">
          Tag people manually
        </h3>

        <!-- Existing manual tags -->
        <div v-if="manualTags.length > 0" class="flex flex-wrap gap-2 mb-3">
          <span
            v-for="tag in manualTags"
            :key="tag.personId"
            class="inline-flex items-center gap-1 px-3 py-1 bg-theme-tertiary text-theme-secondary text-sm rounded-full"
          >
            <svg v-if="tag.boundingBox" class="w-3 h-3 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <svg v-else class="w-3 h-3 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            {{ getPersonById(tag.personId) ? getDisplayName(getPersonById(tag.personId)!) : 'Unknown' }}
            <button
              @click="emit('removeManualTag', tag.personId)"
              class="ml-1 text-theme-muted hover:text-theme-primary"
            >
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </span>
        </div>

        <!-- Manual tag options -->
        <div v-if="manualTagMode === 'none'" class="flex flex-wrap gap-2">
          <button
            @click="startDrawFaceRegion"
            class="px-3 py-2 text-sm border border-dashed border-theme text-theme-muted hover:text-theme-primary hover:border-theme-strong transition-colors rounded-lg flex items-center gap-2"
          >
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Draw face region
          </button>
          <button
            @click="startTagNoFace"
            class="px-3 py-2 text-sm border border-dashed border-theme text-theme-muted hover:text-theme-primary hover:border-theme-strong transition-colors rounded-lg flex items-center gap-2"
          >
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            Tag person (no face)
          </button>
        </div>

        <!-- Person selector after drawing -->
        <div v-if="manualTagMode === 'selectPerson'" class="relative">
          <p class="text-sm text-theme-secondary mb-2">Select person for the marked face:</p>
          <input
            v-model="manualTagSearch"
            type="text"
            placeholder="Search people..."
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:border-theme-strong rounded-lg"
            @keydown.escape="cancelManualTag"
            autofocus
          />

          <div class="mt-1 bg-theme-secondary border border-theme rounded-lg shadow-xl max-h-56 overflow-y-auto z-[100]">
            <!-- Same tree group -->
            <template v-if="filteredPersonsForManualTag.sameTree.length > 0">
              <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                Same tree
              </div>
              <button
                v-for="person in filteredPersonsForManualTag.sameTree"
                :key="person.id"
                @click="handleAddManualTagWithBox(person.id!)"
                class="w-full px-3 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
              >
                <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                  <img v-if="personThumbnails.get(person.id!)" :src="personThumbnails.get(person.id!)" class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                  <div class="text-xs text-theme-muted truncate">
                    <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                    <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                    <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                  </div>
                </div>
              </button>
            </template>
            <!-- Other trees group -->
            <template v-if="filteredPersonsForManualTag.otherTrees.length > 0">
              <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                Other trees
              </div>
              <button
                v-for="person in filteredPersonsForManualTag.otherTrees"
                :key="person.id"
                @click="handleAddManualTagWithBox(person.id!)"
                class="w-full px-3 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
              >
                <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                  <img v-if="personThumbnails.get(person.id!)" :src="personThumbnails.get(person.id!)" class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                  <div class="text-xs text-theme-muted truncate">
                    <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                    <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                    <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                  </div>
                </div>
              </button>
            </template>
            <div v-if="filteredPersonsForManualTag.sameTree.length === 0 && filteredPersonsForManualTag.otherTrees.length === 0" class="px-3 py-2 text-sm text-theme-muted">
              No matching people found
            </div>
          </div>

          <button
            @click="cancelManualTag"
            class="mt-2 text-xs text-theme-muted hover:text-theme-primary"
          >
            Cancel
          </button>
        </div>

        <!-- Person selector for no-face tagging -->
        <div v-if="manualTagMode === 'selectPersonNoFace'" class="relative">
          <p class="text-sm text-theme-secondary mb-2">Select person to tag (without face region):</p>
          <input
            v-model="manualTagSearch"
            type="text"
            placeholder="Search people..."
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:border-theme-strong rounded-lg"
            @keydown.escape="cancelManualTag"
            autofocus
          />

          <div class="mt-1 bg-theme-secondary border border-theme rounded-lg shadow-xl max-h-56 overflow-y-auto z-[100]">
            <!-- Same tree group -->
            <template v-if="filteredPersonsForManualTag.sameTree.length > 0">
              <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                Same tree
              </div>
              <button
                v-for="person in filteredPersonsForManualTag.sameTree"
                :key="person.id"
                @click="handleAddManualTagNoBox(person.id!)"
                class="w-full px-3 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
              >
                <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                  <img v-if="personThumbnails.get(person.id!)" :src="personThumbnails.get(person.id!)" class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                  <div class="text-xs text-theme-muted truncate">
                    <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                    <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                    <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                  </div>
                </div>
              </button>
            </template>
            <!-- Other trees group -->
            <template v-if="filteredPersonsForManualTag.otherTrees.length > 0">
              <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium sticky top-0">
                Other trees
              </div>
              <button
                v-for="person in filteredPersonsForManualTag.otherTrees"
                :key="person.id"
                @click="handleAddManualTagNoBox(person.id!)"
                class="w-full px-3 py-2 text-left hover:bg-theme-tertiary transition-colors flex items-center gap-2"
              >
                <div class="w-8 h-8 flex-shrink-0 rounded bg-theme-tertiary overflow-hidden">
                  <img v-if="personThumbnails.get(person.id!)" :src="personThumbnails.get(person.id!)" class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="text-sm text-theme-primary truncate">{{ getDisplayName(person) }}</div>
                  <div class="text-xs text-theme-muted truncate">
                    <span v-if="getFamilyName(person.familyId)">{{ getFamilyName(person.familyId) }}</span>
                    <span v-if="getFamilyName(person.familyId) && getPersonOrigin(person)"> · </span>
                    <span v-if="getPersonOrigin(person)">{{ getPersonOrigin(person) }}</span>
                  </div>
                </div>
              </button>
            </template>
            <div v-if="filteredPersonsForManualTag.sameTree.length === 0 && filteredPersonsForManualTag.otherTrees.length === 0" class="px-3 py-2 text-sm text-theme-muted">
              No matching people found
            </div>
          </div>

          <button
            @click="cancelManualTag"
            class="mt-2 text-xs text-theme-muted hover:text-theme-primary"
          >
            Cancel
          </button>
        </div>

        <p v-if="manualTagMode === 'none'" class="mt-2 text-xs text-theme-muted">
          Use "Draw face region" if detection missed a face, or "Tag person" for documents without faces.
        </p>
      </div>

      <!-- Derived families (read-only) -->
      <div v-if="derivedFamilies.length > 0" class="mb-6">
        <label class="block text-sm font-medium text-theme-primary mb-2">
          Families
        </label>
        <div class="flex flex-wrap gap-2">
          <span
            v-for="family in derivedFamilies"
            :key="family.id"
            class="px-2.5 py-1 text-xs bg-theme-tertiary text-theme-secondary rounded-full"
          >
            {{ family.name }}
          </span>
        </div>
        <p class="mt-1.5 text-xs text-theme-muted">Automatically derived from tagged people.</p>
      </div>

      <!-- Location -->
      <div class="mb-6">
        <label class="block text-sm font-medium text-theme-primary mb-2">
          Location
        </label>
        <input
          type="text"
          :value="formData.location"
          @input="updateFormData('location', ($event.target as HTMLInputElement).value)"
          placeholder="e.g. Paris, France"
          class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong rounded-lg"
        />
      </div>

      <!-- Description -->
      <div class="mb-6">
        <label class="block text-sm font-medium text-theme-primary mb-2">
          Description
        </label>
        <textarea
          :value="formData.description"
          @input="updateFormData('description', ($event.target as HTMLTextAreaElement).value)"
          :placeholder="placeholder"
          rows="3"
          class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong resize-none rounded-lg"
        />
      </div>

      <!-- Date taken -->
      <div class="mb-6">
        <label class="block text-sm font-medium text-theme-primary mb-2">
          Date taken
        </label>
        <div class="flex flex-wrap items-center gap-3">
          <input
            :type="formData.yearOnly ? 'number' : 'date'"
            :value="formData.dateTaken"
            @input="updateFormData('dateTaken', ($event.target as HTMLInputElement).value)"
            :placeholder="formData.yearOnly ? 'e.g. 1987' : ''"
            :min="formData.yearOnly ? 1800 : undefined"
            :max="formData.yearOnly ? new Date().getFullYear() : undefined"
            class="flex-1 min-w-[140px] px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:border-theme-strong rounded-lg"
          />

          <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
            <input
              type="checkbox"
              :checked="formData.dateApproximate"
              @change="updateFormData('dateApproximate', ($event.target as HTMLInputElement).checked)"
              class="accent-[var(--accent-bg)] rounded"
            />
            Approximate
          </label>

          <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
            <input
              type="checkbox"
              :checked="formData.yearOnly"
              @change="updateFormData('yearOnly', ($event.target as HTMLInputElement).checked)"
              class="accent-[var(--accent-bg)] rounded"
            />
            Year only
          </label>
        </div>
      </div>

      <!-- Actions -->
      <div class="flex justify-end gap-3 pt-4 border-t border-theme">
        <button
          @click="emit('cancel')"
          :disabled="isSubmitting"
          class="px-4 py-2 text-sm text-theme-secondary hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors disabled:opacity-50 rounded-full"
        >
          Discard
        </button>
        <button
          @click="emit('save')"
          :disabled="isSubmitting || !hasAnchor"
          class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 transition-opacity disabled:opacity-50 rounded-full"
        >
          {{ isSubmitting ? 'Saving...' : 'Save' }}
        </button>
      </div>
    </div>
  </div>

</template>
