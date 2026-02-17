<script setup lang="ts">
import { ref, computed } from 'vue'
import { db } from '../db'
import { personRepository } from '../db/repositories/PersonRepository'
import { faceService, type FaceDetectionResult } from '../services/faceDetection'
import type { Person, Tag } from '../types'
import { getDisplayName } from '../types'

const props = defineProps<{
  photoId: number
  faces: FaceDetectionResult[]
}>()

const emit = defineEmits<{
  close: []
  tagsCreated: [tags: Tag[]]
}>()

// State for each detected face
interface FaceState {
  face: FaceDetectionResult
  selectedPersonId: number | null
  isCreatingNew: boolean
  newPersonName: string
  status: 'pending' | 'confirmed' | 'skipped'
}

const faceStates = ref<FaceState[]>(
  props.faces.map(face => ({
    face,
    selectedPersonId: face.suggestedPerson?.id || null,
    isCreatingNew: false,
    newPersonName: '',
    status: 'pending' as const
  }))
)

const allPersons = ref<Person[]>([])
const isLoading = ref(true)
const isSaving = ref(false)

// Load all persons for selection
const loadPersons = async () => {
  isLoading.value = true
  allPersons.value = await db.persons.toArray()
  isLoading.value = false
}
loadPersons()

// Computed
const pendingFaces = computed(() => faceStates.value.filter(s => s.status === 'pending'))
const confirmedFaces = computed(() => faceStates.value.filter(s => s.status === 'confirmed'))

const canConfirmAll = computed(() =>
  pendingFaces.value.every(s => s.selectedPersonId !== null || s.isCreatingNew)
)

// Actions
const selectPerson = (state: FaceState, personId: number) => {
  state.selectedPersonId = personId
  state.isCreatingNew = false
  state.newPersonName = ''
}

const startCreatingNew = (state: FaceState) => {
  state.isCreatingNew = true
  state.selectedPersonId = null
}

const cancelCreatingNew = (state: FaceState) => {
  state.isCreatingNew = false
  state.newPersonName = ''
}

const confirmFace = async (state: FaceState) => {
  if (state.status !== 'pending') return

  let personId = state.selectedPersonId

  // Create new person if needed
  if (state.isCreatingNew && state.newPersonName.trim()) {
    const nameParts = state.newPersonName.trim().split(' ')
    const firstName = nameParts[0]
    const lastName = nameParts.slice(1).join(' ') || nameParts[0] // Use first name as last name if no space
    const newPersonId = await personRepository.create({
      firstName,
      lastName,
      bio: '',
      anecdotes: []
    })
    personId = newPersonId
    // Fetch the new person to add to the list
    const newPerson = await db.persons.get(newPersonId)
    if (newPerson) {
      allPersons.value.push(newPerson)
    }
    state.selectedPersonId = personId
    state.isCreatingNew = false
  }

  if (!personId) return

  state.status = 'confirmed'
}

const skipFace = (state: FaceState) => {
  state.status = 'skipped'
}

const resetFace = (state: FaceState) => {
  state.status = 'pending'
}

const confirmAll = async () => {
  for (const state of pendingFaces.value) {
    if (state.selectedPersonId || (state.isCreatingNew && state.newPersonName.trim())) {
      await confirmFace(state)
    }
  }
}

const skipAll = () => {
  for (const state of pendingFaces.value) {
    skipFace(state)
  }
}

// Save all confirmed faces as tags
const saveConfirmedTags = async () => {
  if (confirmedFaces.value.length === 0) {
    emit('close')
    return
  }

  isSaving.value = true
  const createdTags: Tag[] = []

  try {
    for (const state of confirmedFaces.value) {
      if (!state.selectedPersonId) continue

      const { boundingBox, croppedFaceDataUrl, embedding } = state.face

      // Convert data URL to blob for storage
      const response = await fetch(croppedFaceDataUrl)
      const croppedFaceBlob = await response.blob()

      // Create tag
      const tag: Tag = {
        personId: state.selectedPersonId,
        photoId: props.photoId,
        x: boundingBox.x,
        y: boundingBox.y,
        width: boundingBox.width,
        height: boundingBox.height,
        croppedFaceBlob,
        createdAt: new Date().toISOString(),
        autoDetected: true,
        confidence: state.face.confidence
      }

      const tagId = await db.tags.add(tag)
      tag.id = tagId
      createdTags.push(tag)

      // Save embedding if available
      if (embedding) {
        await faceService.saveEmbedding(state.selectedPersonId, embedding, tagId)
      }
    }

    emit('tagsCreated', createdTags)
    emit('close')
  } catch (error) {
    console.error('Error saving tags:', error)
    alert('Failed to save some tags. Please try again.')
  } finally {
    isSaving.value = false
  }
}

const getPersonName = (personId: number) => {
  const person = allPersons.value.find(p => p.id === personId)
  return person ? getDisplayName(person) : 'Unknown'
}
</script>

<template>
  <div class="face-detection-results bg-theme-secondary border border-theme p-4">
    <div class="flex items-center justify-between mb-4">
      <h3 class="text-lg font-medium text-theme-primary">
        {{ faces.length }} face{{ faces.length !== 1 ? 's' : '' }} detected
      </h3>
      <button
        @click="emit('close')"
        class="text-theme-muted hover:text-theme-primary"
      >
        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <div v-if="isLoading" class="text-center py-8 text-theme-muted">
      Loading...
    </div>

    <div v-else class="space-y-4">
      <!-- Face cards -->
      <div
        v-for="(state, index) in faceStates"
        :key="index"
        class="flex gap-4 p-3 border border-theme"
        :class="{
          'bg-theme-tertiary': state.status === 'pending',
          'bg-green-900/20 border-green-700': state.status === 'confirmed',
          'opacity-50': state.status === 'skipped'
        }"
      >
        <!-- Face thumbnail -->
        <div class="flex-shrink-0">
          <img
            :src="state.face.croppedFaceDataUrl"
            alt="Detected face"
            class="w-20 h-20 object-cover rounded"
          />
        </div>

        <!-- Face info and actions -->
        <div class="flex-1 min-w-0">
          <!-- Confirmed state -->
          <div v-if="state.status === 'confirmed'" class="flex items-center justify-between">
            <div>
              <span class="text-sm text-green-400">Tagged as:</span>
              <span class="ml-2 text-theme-primary font-medium">
                {{ getPersonName(state.selectedPersonId!) }}
              </span>
            </div>
            <button
              @click="resetFace(state)"
              class="text-xs text-theme-muted hover:text-theme-primary"
            >
              Change
            </button>
          </div>

          <!-- Skipped state -->
          <div v-else-if="state.status === 'skipped'" class="flex items-center justify-between">
            <span class="text-sm text-theme-muted">Skipped</span>
            <button
              @click="resetFace(state)"
              class="text-xs text-theme-muted hover:text-theme-primary"
            >
              Restore
            </button>
          </div>

          <!-- Pending state -->
          <div v-else>
            <!-- Suggested match -->
            <div v-if="state.face.suggestedPerson && !state.isCreatingNew" class="mb-2">
              <span class="text-xs text-theme-muted">Suggested:</span>
              <button
                @click="selectPerson(state, state.face.suggestedPerson!.id!)"
                class="ml-2 text-sm font-medium hover:underline"
                :class="state.selectedPersonId === state.face.suggestedPerson.id ? 'text-[var(--accent-bg)]' : 'text-theme-primary'"
              >
                {{ getDisplayName(state.face.suggestedPerson) }}
                <span class="text-theme-muted font-normal">
                  ({{ (state.face.confidence! * 100).toFixed(0) }}%)
                </span>
              </button>
            </div>

            <!-- Person selector -->
            <div v-if="!state.isCreatingNew" class="flex flex-wrap gap-2 mb-2">
              <select
                v-model="state.selectedPersonId"
                class="flex-1 min-w-[150px] px-2 py-1 text-sm border border-theme bg-theme-tertiary text-theme-primary"
              >
                <option :value="null">Select person...</option>
                <option
                  v-for="person in allPersons"
                  :key="person.id"
                  :value="person.id"
                >
                  {{ getDisplayName(person) }}
                </option>
              </select>
              <button
                @click="startCreatingNew(state)"
                class="px-2 py-1 text-xs border border-theme text-theme-secondary hover:text-theme-primary"
              >
                + New
              </button>
            </div>

            <!-- Create new person form -->
            <div v-if="state.isCreatingNew" class="flex gap-2 mb-2">
              <input
                v-model="state.newPersonName"
                type="text"
                placeholder="Enter name..."
                class="flex-1 px-2 py-1 text-sm border border-theme bg-theme-tertiary text-theme-primary"
                @keyup.enter="confirmFace(state)"
              />
              <button
                @click="cancelCreatingNew(state)"
                class="text-xs text-theme-muted hover:text-theme-primary"
              >
                Cancel
              </button>
            </div>

            <!-- Action buttons -->
            <div class="flex gap-2">
              <button
                @click="confirmFace(state)"
                :disabled="!state.selectedPersonId && !(state.isCreatingNew && state.newPersonName.trim())"
                class="px-3 py-1 text-xs bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Confirm
              </button>
              <button
                @click="skipFace(state)"
                class="px-3 py-1 text-xs text-theme-muted hover:text-theme-primary"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Bulk actions -->
      <div v-if="pendingFaces.length > 0" class="flex gap-2 pt-2 border-t border-theme">
        <button
          v-if="canConfirmAll"
          @click="confirmAll"
          class="px-3 py-1 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80"
        >
          Confirm All
        </button>
        <button
          @click="skipAll"
          class="px-3 py-1 text-sm text-theme-muted hover:text-theme-primary"
        >
          Skip All
        </button>
      </div>

      <!-- Save button -->
      <div class="flex justify-end pt-4 border-t border-theme">
        <button
          @click="saveConfirmedTags"
          :disabled="isSaving"
          class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50"
        >
          {{ isSaving ? 'Saving...' : `Save ${confirmedFaces.length} Tag${confirmedFaces.length !== 1 ? 's' : ''}` }}
        </button>
      </div>
    </div>
  </div>
</template>
