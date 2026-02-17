<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { photoRepository } from '../db/repositories/PhotoRepository'
import { tagRepository } from '../db/repositories/TagRepository'
import { personRepository } from '../db/repositories/PersonRepository'
import { faceService, type FaceDetectionResult } from '../services/faceDetection'
import FaceDetectionResults from '../components/FaceDetectionResults.vue'
import type { Photo, Tag, Person } from '../types'
import { getDisplayName } from '../types'

const route = useRoute()
const router = useRouter()

const photo = ref<Photo | null>(null)
const tags = ref<Tag[]>([])
const persons = ref<Person[]>([])
const allPersons = ref<Person[]>([])
const photoUrl = ref<string | null>(null)

// Drawing state
const isDrawing = ref(false)
const drawStart = ref<{ x: number; y: number } | null>(null)
const currentRect = ref<{ x: number; y: number; width: number; height: number } | null>(null)
const imageContainer = ref<HTMLDivElement | null>(null)

// Tag assignment state
const showTagModal = ref(false)
const pendingRect = ref<{ x: number; y: number; width: number; height: number } | null>(null)
const searchQuery = ref('')
const showCreatePerson = ref(false)
const newPersonName = ref('')

// Face detection state
const isDetectingFaces = ref(false)
const detectionProgress = ref('')
const detectedFaces = ref<FaceDetectionResult[]>([])
const showFaceResults = ref(false)

onMounted(async () => {
  const id = parseInt(route.params.id as string)
  const result = await photoRepository.getWithTags(id)
  if (!result) {
    router.push('/gallery')
    return
  }
  photo.value = result.photo
  tags.value = result.tags
  persons.value = result.persons
  photoUrl.value = URL.createObjectURL(result.photo.imageBlob)
  allPersons.value = await personRepository.getAll()
})

const filteredPersons = computed(() => {
  if (!searchQuery.value) return allPersons.value
  const query = searchQuery.value.toLowerCase()
  return allPersons.value.filter(p => getDisplayName(p).toLowerCase().includes(query))
})

const getPersonForTag = (tag: Tag): Person | undefined => {
  return persons.value.find(p => p.id === tag.personId)
}

// Drawing handlers
const startDrawing = (e: MouseEvent) => {
  if (!imageContainer.value) return
  const rect = imageContainer.value.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / rect.width) * 100
  const y = ((e.clientY - rect.top) / rect.height) * 100
  isDrawing.value = true
  drawStart.value = { x, y }
  currentRect.value = { x, y, width: 0, height: 0 }
}

const draw = (e: MouseEvent) => {
  if (!isDrawing.value || !drawStart.value || !imageContainer.value) return
  const rect = imageContainer.value.getBoundingClientRect()
  const currentX = ((e.clientX - rect.left) / rect.width) * 100
  const currentY = ((e.clientY - rect.top) / rect.height) * 100

  const x = Math.min(drawStart.value.x, currentX)
  const y = Math.min(drawStart.value.y, currentY)
  const width = Math.abs(currentX - drawStart.value.x)
  const height = Math.abs(currentY - drawStart.value.y)

  currentRect.value = { x, y, width, height }
}

const endDrawing = () => {
  if (!isDrawing.value) return
  isDrawing.value = false

  if (currentRect.value && currentRect.value.width > 2 && currentRect.value.height > 2) {
    pendingRect.value = { ...currentRect.value }
    showTagModal.value = true
  }
  currentRect.value = null
  drawStart.value = null
}

// Tag management
const assignTag = async (person: Person) => {
  if (!pendingRect.value || !photo.value?.id) return

  await tagRepository.create({
    personId: person.id!,
    photoId: photo.value.id,
    x: pendingRect.value.x,
    y: pendingRect.value.y,
    width: pendingRect.value.width,
    height: pendingRect.value.height,
  })

  // Reload tags
  const result = await photoRepository.getWithTags(photo.value.id)
  if (result) {
    tags.value = result.tags
    persons.value = result.persons
  }

  closeTagModal()
}

const createAndAssignPerson = async () => {
  if (!newPersonName.value.trim()) return

  const nameParts = newPersonName.value.trim().split(' ')
  const firstName = nameParts[0]
  const lastName = nameParts.slice(1).join(' ') || nameParts[0]
  const personId = await personRepository.create({
    firstName,
    lastName,
    bio: '',
    anecdotes: [],
  })

  const newPerson = await personRepository.getById(personId)
  if (newPerson) {
    allPersons.value.push(newPerson)
    await assignTag(newPerson)
  }

  newPersonName.value = ''
  showCreatePerson.value = false
}

const removeTag = async (tag: Tag) => {
  if (!confirm('Remove this tag?')) return
  await tagRepository.delete(tag.id!)

  const result = await photoRepository.getWithTags(photo.value!.id!)
  if (result) {
    tags.value = result.tags
    persons.value = result.persons
  }
}

const closeTagModal = () => {
  showTagModal.value = false
  pendingRect.value = null
  searchQuery.value = ''
  showCreatePerson.value = false
  newPersonName.value = ''
}

const deletePhoto = async () => {
  if (!photo.value?.id) return
  if (!confirm('Delete this photo? This cannot be undone.')) return

  await photoRepository.delete(photo.value.id)
  router.push('/gallery')
}

const formatDate = (dateStr?: string) => {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

// Face detection functions
const runFaceDetection = async () => {
  if (!photoUrl.value || !photo.value?.id) return

  isDetectingFaces.value = true
  detectedFaces.value = []

  try {
    // Create image element for detection
    const img = new Image()
    img.crossOrigin = 'anonymous'

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = reject
      img.src = photoUrl.value!
    })

    // Initialize models if needed
    if (!faceService.isInitialized) {
      detectionProgress.value = faceService.loadingProgress || 'Loading AI models...'
    }

    // Detect and match faces
    detectionProgress.value = 'Detecting faces...'
    const faces = await faceService.detectAndMatch(img)

    if (faces.length > 0) {
      detectedFaces.value = faces
      showFaceResults.value = true
    } else {
      alert('No faces detected in this photo.')
    }
  } catch (error) {
    console.error('Face detection failed:', error)
    alert('Face detection failed. Please try again.')
  } finally {
    isDetectingFaces.value = false
    detectionProgress.value = ''
  }
}

const handleFaceResultsClose = () => {
  showFaceResults.value = false
  detectedFaces.value = []
}

const handleTagsCreated = async () => {
  showFaceResults.value = false
  detectedFaces.value = []

  // Reload tags
  if (photo.value?.id) {
    const result = await photoRepository.getWithTags(photo.value.id)
    if (result) {
      tags.value = result.tags
      persons.value = result.persons
    }
  }
}
</script>

<template>
  <div v-if="photo" class="max-w-4xl">
    <div class="flex items-center justify-between mb-6">
      <router-link to="/gallery" class="text-sm text-ink-600 hover:text-ink-900">
        ← Back to Gallery
      </router-link>
      <button
        @click="deletePhoto"
        class="text-sm text-red-600 hover:text-red-800"
      >
        Delete Photo
      </button>
    </div>

    <div class="mb-8">
      <div
        ref="imageContainer"
        class="relative inline-block cursor-crosshair select-none"
        @mousedown="startDrawing"
        @mousemove="draw"
        @mouseup="endDrawing"
        @mouseleave="endDrawing"
      >
        <img
          :src="photoUrl!"
          :alt="photo.description || 'Photo'"
          class="max-w-full max-h-[70vh]"
          draggable="false"
        />

        <!-- Existing tags -->
        <div
          v-for="tag in tags"
          :key="tag.id"
          class="absolute border-2 border-white/80 hover:border-white group"
          :style="{
            left: `${tag.x}%`,
            top: `${tag.y}%`,
            width: `${tag.width}%`,
            height: `${tag.height}%`,
          }"
        >
          <div
            class="absolute -bottom-8 left-0 bg-ink-900 text-white text-xs px-2 py-1 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <router-link
              :to="{ name: 'person-profile', params: { id: tag.personId } }"
              class="text-white no-underline"
            >
              {{ getPersonForTag(tag) ? getDisplayName(getPersonForTag(tag)!) : '' }}
            </router-link>
            <button
              @click.stop="removeTag(tag)"
              class="ml-2 text-white/70 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>

        <!-- Current drawing rectangle -->
        <div
          v-if="currentRect"
          class="absolute border-2 border-dashed border-ink-600 bg-ink-400/20 pointer-events-none"
          :style="{
            left: `${currentRect.x}%`,
            top: `${currentRect.y}%`,
            width: `${currentRect.width}%`,
            height: `${currentRect.height}%`,
          }"
        ></div>
      </div>
      <div class="flex items-center gap-4 mt-2">
        <p class="text-sm text-ink-500">
          Draw a rectangle around a face to tag someone
        </p>
        <button
          @click="runFaceDetection"
          :disabled="isDetectingFaces"
          class="px-3 py-1 text-sm border border-ink-300 text-ink-700 hover:border-ink-500 hover:bg-ink-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          <svg v-if="isDetectingFaces" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <span>{{ isDetectingFaces ? (detectionProgress || 'Detecting...') : 'Detect Faces' }}</span>
        </button>
      </div>

      <!-- Face Detection Results -->
      <div v-if="showFaceResults && photo.id" class="mt-4">
        <FaceDetectionResults
          :photo-id="photo.id"
          :faces="detectedFaces"
          @close="handleFaceResultsClose"
          @tags-created="handleTagsCreated"
        />
      </div>
    </div>

    <div class="grid grid-cols-2 gap-8">
      <div>
        <h2 class="text-xl font-serif border-b border-ink-200 pb-2 mb-4">
          Details
        </h2>
        <dl class="space-y-2">
          <div v-if="photo.dateTaken">
            <dt class="text-sm text-ink-500">Date Taken</dt>
            <dd class="text-ink-800">{{ formatDate(photo.dateTaken) }}</dd>
          </div>
          <div v-if="photo.location">
            <dt class="text-sm text-ink-500">Location</dt>
            <dd class="text-ink-800">{{ photo.location }}</dd>
          </div>
          <div v-if="photo.description">
            <dt class="text-sm text-ink-500">Description</dt>
            <dd class="text-ink-800">{{ photo.description }}</dd>
          </div>
        </dl>
      </div>

      <div v-if="tags.length > 0">
        <h2 class="text-xl font-serif border-b border-ink-200 pb-2 mb-4">
          People in this Photo
        </h2>
        <ul class="space-y-2">
          <li v-for="tag in tags" :key="tag.id">
            <router-link
              :to="{ name: 'person-profile', params: { id: tag.personId } }"
              class="text-ink-700 hover:text-ink-900"
            >
              {{ getPersonForTag(tag) ? getDisplayName(getPersonForTag(tag)!) : '' }}
            </router-link>
          </li>
        </ul>
      </div>
    </div>

    <!-- Tag Assignment Modal -->
    <div
      v-if="showTagModal"
      class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      @click.self="closeTagModal"
    >
      <div class="bg-white p-6 w-96 max-h-[80vh] overflow-y-auto">
        <h3 class="text-lg font-serif font-semibold mb-4">Tag Person</h3>

        <div v-if="!showCreatePerson">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search for a person..."
            class="w-full px-4 py-2 border border-ink-200 mb-4 focus:outline-none focus:border-ink-400"
          />

          <ul class="max-h-48 overflow-y-auto mb-4">
            <li
              v-for="person in filteredPersons"
              :key="person.id"
              @click="assignTag(person)"
              class="px-3 py-2 hover:bg-ink-100 cursor-pointer"
            >
              {{ getDisplayName(person) }}
            </li>
            <li
              v-if="filteredPersons.length === 0"
              class="px-3 py-2 text-ink-500"
            >
              No people found
            </li>
          </ul>

          <button
            @click="showCreatePerson = true"
            class="w-full py-2 border border-ink-300 text-ink-700 hover:border-ink-400"
          >
            + Create New Person
          </button>
        </div>

        <div v-else>
          <input
            v-model="newPersonName"
            type="text"
            placeholder="Enter person's name..."
            class="w-full px-4 py-2 border border-ink-200 mb-4 focus:outline-none focus:border-ink-400"
            @keyup.enter="createAndAssignPerson"
          />

          <div class="flex gap-2">
            <button
              @click="createAndAssignPerson"
              :disabled="!newPersonName.trim()"
              class="flex-1 py-2 bg-ink-900 text-white hover:bg-ink-800 disabled:opacity-50"
            >
              Create & Tag
            </button>
            <button
              @click="showCreatePerson = false"
              class="px-4 py-2 border border-ink-300 text-ink-700"
            >
              Back
            </button>
          </div>
        </div>

        <button
          @click="closeTagModal"
          class="mt-4 w-full py-2 text-ink-600 hover:text-ink-900"
        >
          Cancel
        </button>
      </div>
    </div>
  </div>
</template>
