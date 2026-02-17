<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { db } from '../db'
import { photoRepository } from '../db/repositories/PhotoRepository'
import { tagRepository } from '../db/repositories/TagRepository'
import { personRepository } from '../db/repositories/PersonRepository'
import { faceService } from '../services/faceDetection'
import type { Person } from '../types'
import { getDisplayName } from '../types'
import { normalizeSerbian } from '../composables/useSmartSearch'
import { useAuth } from '../composables/useAuth'

// Auth
const { accessibleFamilyIds } = useAuth()

// State
const persons = ref<Person[]>([])
const isLoading = ref(true)
const isSaving = ref(false)

// Image state
const imageFile = ref<File | null>(null)
const imageUrl = ref<string | null>(null)
const imageElement = ref<HTMLImageElement | null>(null)

// Canvas refs
const canvasRef = ref<HTMLCanvasElement | null>(null)

// Canvas dimensions
const CANVAS_WIDTH = 700
const CANVAS_HEIGHT = 500

// Image dimensions on canvas
const imageOnCanvas = ref({ x: 0, y: 0, width: 0, height: 0 })

// Face detection state
const threshold = ref(0.8)
const isDetectingFaces = ref(false)
const detectionProgress = ref('')

// Recognition state (Phase 2)
const isRecognizing = ref(false)
const recognitionProgress = ref({ current: 0, total: 0 })

// Face items
interface FaceItem {
  id: string
  boundingBox: { x: number; y: number; width: number; height: number }
  croppedDataUrl: string
  isAutoDetected: boolean
  selectedPersonId: number | null
  suggestedPerson?: Person
  suggestedConfidence?: number
  embedding?: number[]
  recognitionStatus: 'pending' | 'processing' | 'done' | 'error'
}

const faces = ref<FaceItem[]>([])

// Manual drawing state
const isDrawing = ref(false)
const drawStart = ref<{ x: number; y: number } | null>(null)
const currentRect = ref<{ x: number; y: number; width: number; height: number } | null>(null)

// Person search state
const faceSearchQueries = ref<Map<string, string>>(new Map())
const activeFaceSearch = ref<string | null>(null)

// Track session familyIds (from faces already assigned in this session)
const sessionFamilyIds = computed(() => {
  const familyIds = new Set<number>()
  for (const face of faces.value) {
    if (face.selectedPersonId) {
      const person = persons.value.find(p => p.id === face.selectedPersonId)
      if (person?.familyId) familyIds.add(person.familyId)
    }
  }
  return familyIds
})

// "Your trees" = session families if any tags exist, otherwise ALL accessible families
const currentTreeIds = computed(() => {
  if (sessionFamilyIds.value.size > 0) return sessionFamilyIds.value
  return new Set(accessibleFamilyIds.value)
})

// Get search query for a face
const getFaceSearchQuery = (faceId: string) => {
  return faceSearchQueries.value.get(faceId) || ''
}

// Set search query for a face
const setFaceSearchQuery = (faceId: string, query: string) => {
  faceSearchQueries.value.set(faceId, query)
}

// Get filtered & grouped search results for a face
const getSearchResults = (faceId: string) => {
  const query = getFaceSearchQuery(faceId)
  if (!query.trim()) return { sameTree: [] as Person[], otherTrees: [] as Person[] }

  const normalizedQuery = normalizeSerbian(query.toLowerCase())

  const matched = persons.value.filter(p => {
    const name = normalizeSerbian(getDisplayName(p).toLowerCase())
    return name.includes(normalizedQuery)
  })

  // Group: current tree first, other accessible trees second
  const sameTree: Person[] = []
  const otherTrees: Person[] = []
  const treeIds = currentTreeIds.value

  for (const p of matched) {
    if (p.familyId && treeIds.has(p.familyId)) {
      sameTree.push(p)
    } else {
      otherTrees.push(p)
    }
  }

  return {
    sameTree: sameTree.slice(0, 7),
    otherTrees: otherTrees.slice(0, 10 - sameTree.slice(0, 7).length),
  }
}

// Open search for a face
const openFaceSearch = (faceId: string) => {
  activeFaceSearch.value = faceId
  faceSearchQueries.value.set(faceId, '')
}

// Close search for a face
const closeFaceSearch = () => {
  activeFaceSearch.value = null
}

// Handle blur with delay (to allow clicking on dropdown items)
const handleSearchBlur = () => {
  setTimeout(() => {
    closeFaceSearch()
  }, 150)
}

// Select person for a face from search
const selectPersonFromSearch = (faceId: string, personId: number) => {
  const face = faces.value.find(f => f.id === faceId)
  if (face) {
    face.selectedPersonId = personId
  }
  closeFaceSearch()
}

// Accept AI suggestion
const acceptSuggestion = (faceId: string) => {
  const face = faces.value.find(f => f.id === faceId)
  if (face?.suggestedPerson?.id) {
    face.selectedPersonId = face.suggestedPerson.id
  }
}

// Reject AI suggestion (clear selection, open search)
const rejectSuggestion = (faceId: string) => {
  const face = faces.value.find(f => f.id === faceId)
  if (face) {
    face.selectedPersonId = null
  }
  openFaceSearch(faceId)
}

// Clear person assignment
const clearPersonAssignment = (faceId: string) => {
  const face = faces.value.find(f => f.id === faceId)
  if (face) {
    face.selectedPersonId = null
  }
}

// Create new person state
const showCreatePerson = ref(false)
const newPersonName = ref('')

onMounted(async () => {
  const allPersons = await personRepository.getAll()
  // Only show persons from trees the user has access to
  const accessibleIds = new Set(accessibleFamilyIds.value)
  persons.value = allPersons.filter(p => p.familyId != null && accessibleIds.has(p.familyId))
  isLoading.value = false
})

onUnmounted(() => {
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value)
  }
})

// Computed
const taggedFacesCount = computed(() => faces.value.filter(f => f.selectedPersonId).length)

const canSave = computed(() => taggedFacesCount.value > 0 && !isSaving.value && !isDetectingFaces.value)

// Handle file selection
const handleFileSelect = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (file) {
    loadImage(file)
  }
}

// Handle drag and drop
const handleDrop = (event: DragEvent) => {
  event.preventDefault()
  const file = event.dataTransfer?.files?.[0]
  if (file && file.type.startsWith('image/')) {
    loadImage(file)
  }
}

const handleDragOver = (event: DragEvent) => {
  event.preventDefault()
}

// Load image
const loadImage = (file: File) => {
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value)
  }

  imageFile.value = file
  imageUrl.value = URL.createObjectURL(file)

  const img = new Image()
  img.onload = async () => {
    imageElement.value = img
    await nextTick()
    drawCanvas()
    // Auto-detect faces
    await detectFaces()
  }
  img.src = imageUrl.value
}

// Draw canvas with image and bounding boxes
const drawCanvas = () => {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  const img = imageElement.value

  if (!canvas || !ctx || !img) return

  // Clear canvas
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Calculate image dimensions to fit canvas
  const imgAspect = img.width / img.height
  const canvasAspect = CANVAS_WIDTH / CANVAS_HEIGHT

  let drawWidth, drawHeight, drawX, drawY

  if (imgAspect > canvasAspect) {
    drawWidth = CANVAS_WIDTH
    drawHeight = CANVAS_WIDTH / imgAspect
    drawX = 0
    drawY = (CANVAS_HEIGHT - drawHeight) / 2
  } else {
    drawHeight = CANVAS_HEIGHT
    drawWidth = CANVAS_HEIGHT * imgAspect
    drawX = (CANVAS_WIDTH - drawWidth) / 2
    drawY = 0
  }

  imageOnCanvas.value = { x: drawX, y: drawY, width: drawWidth, height: drawHeight }

  // Draw image
  ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight)

  // Draw face bounding boxes
  faces.value.forEach((face, index) => {
    const faceX = drawX + (face.boundingBox.x / 100) * drawWidth
    const faceY = drawY + (face.boundingBox.y / 100) * drawHeight
    const faceW = (face.boundingBox.width / 100) * drawWidth
    const faceH = (face.boundingBox.height / 100) * drawHeight

    // Style based on auto/manual detection
    if (face.isAutoDetected) {
      ctx.strokeStyle = '#00ff00'
      ctx.setLineDash([5, 5])
    } else {
      ctx.strokeStyle = '#3b82f6'
      ctx.setLineDash([])
    }
    ctx.lineWidth = 2
    ctx.strokeRect(faceX, faceY, faceW, faceH)

    // Draw face number
    ctx.setLineDash([])
    ctx.fillStyle = face.isAutoDetected ? '#00ff00' : '#3b82f6'
    ctx.fillRect(faceX, faceY - 20, 24, 20)
    ctx.fillStyle = '#000'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText(`${index + 1}`, faceX + 7, faceY - 5)
  })

  // Draw current drawing rectangle
  if (currentRect.value) {
    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 2
    ctx.setLineDash([3, 3])

    const rectX = drawX + (currentRect.value.x / 100) * drawWidth
    const rectY = drawY + (currentRect.value.y / 100) * drawHeight
    const rectW = (currentRect.value.width / 100) * drawWidth
    const rectH = (currentRect.value.height / 100) * drawHeight

    ctx.strokeRect(rectX, rectY, rectW, rectH)
    ctx.setLineDash([])
  }
}

// Detect faces - Phase 1: Detection, Phase 2: Recognition
const detectFaces = async () => {
  if (!imageElement.value) return

  isDetectingFaces.value = true
  detectionProgress.value = 'Initializing AI models...'

  try {
    // Clear only auto-detected faces, keep manual ones
    faces.value = faces.value.filter(f => !f.isAutoDetected)

    // PHASE 1: Detection (fast)
    detectionProgress.value = 'Detecting Faces...'
    const detectedFaces = await faceService.detectFaces(imageElement.value, threshold.value)

    // Immediately show ALL faces with pending status
    for (const detected of detectedFaces) {
      faces.value.push({
        id: crypto.randomUUID(),
        boundingBox: detected.boundingBox,
        croppedDataUrl: detected.croppedFaceDataUrl,
        isAutoDetected: true,
        selectedPersonId: null,
        recognitionStatus: 'pending'
      })
    }

    drawCanvas()
    isDetectingFaces.value = false
    detectionProgress.value = ''

    // PHASE 2: Recognition (slow, sequential)
    const pendingFaces = faces.value.filter(f => f.isAutoDetected && f.recognitionStatus === 'pending')
    if (pendingFaces.length > 0) {
      isRecognizing.value = true
      recognitionProgress.value = { current: 0, total: pendingFaces.length }

      for (const face of faces.value) {
        if (!face.isAutoDetected || face.recognitionStatus !== 'pending') continue

        // Update status to processing
        face.recognitionStatus = 'processing'
        recognitionProgress.value.current++

        try {
          const embedding = await faceService.generateEmbedding(face.croppedDataUrl)
          face.embedding = embedding

          const match = await faceService.findMatch(embedding)
          if (match) {
            face.suggestedPerson = match.person
            face.suggestedConfidence = match.confidence
            // Auto-select only if confidence is high enough
            if (match.confidence >= 0.55) {
              face.selectedPersonId = match.person.id ?? null
            }
          }

          face.recognitionStatus = 'done'
        } catch (e) {
          console.warn('Failed to recognize face:', e)
          face.recognitionStatus = 'error'
        }
      }

      isRecognizing.value = false
    }

  } catch (error) {
    console.error('Face detection failed:', error)
    alert('Face detection failed. Please try again.')
    isDetectingFaces.value = false
  }
}

// Re-detect faces with current threshold
const redetectFaces = async () => {
  await detectFaces()
}

// Manual drawing handlers
const handleCanvasMouseDown = (event: MouseEvent) => {
  if (!imageElement.value || isDetectingFaces.value) return

  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.left) * (CANVAS_WIDTH / rect.width)
  const y = (event.clientY - rect.top) * (CANVAS_HEIGHT / rect.height)

  // Convert to percentage coordinates relative to image
  const imgX = ((x - imageOnCanvas.value.x) / imageOnCanvas.value.width) * 100
  const imgY = ((y - imageOnCanvas.value.y) / imageOnCanvas.value.height) * 100

  // Check if click is within image bounds
  if (imgX >= 0 && imgX <= 100 && imgY >= 0 && imgY <= 100) {
    isDrawing.value = true
    drawStart.value = { x: imgX, y: imgY }
    currentRect.value = { x: imgX, y: imgY, width: 0, height: 0 }
  }
}

const handleCanvasMouseMove = (event: MouseEvent) => {
  if (!isDrawing.value || !drawStart.value) return

  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.left) * (CANVAS_WIDTH / rect.width)
  const y = (event.clientY - rect.top) * (CANVAS_HEIGHT / rect.height)

  // Convert to percentage coordinates
  let currentX = ((x - imageOnCanvas.value.x) / imageOnCanvas.value.width) * 100
  let currentY = ((y - imageOnCanvas.value.y) / imageOnCanvas.value.height) * 100

  // Clamp to image bounds
  currentX = Math.max(0, Math.min(100, currentX))
  currentY = Math.max(0, Math.min(100, currentY))

  const rectX = Math.min(drawStart.value.x, currentX)
  const rectY = Math.min(drawStart.value.y, currentY)
  const rectW = Math.abs(currentX - drawStart.value.x)
  const rectH = Math.abs(currentY - drawStart.value.y)

  currentRect.value = { x: rectX, y: rectY, width: rectW, height: rectH }
  drawCanvas()
}

const handleCanvasMouseUp = async () => {
  if (!isDrawing.value || !currentRect.value) {
    isDrawing.value = false
    return
  }

  isDrawing.value = false

  // Only add if rectangle is big enough (at least 3% in each dimension)
  if (currentRect.value.width >= 3 && currentRect.value.height >= 3) {
    await addManualFace(currentRect.value)
  }

  currentRect.value = null
  drawStart.value = null
  drawCanvas()
}

// Add manual face
const addManualFace = async (boundingBox: { x: number; y: number; width: number; height: number }) => {
  if (!imageElement.value) return

  // Crop face from image
  const img = imageElement.value
  const canvas = document.createElement('canvas')
  canvas.width = 224
  canvas.height = 224
  const ctx = canvas.getContext('2d')!

  // Add padding
  const padding = 0.1
  const srcX = Math.max(0, (boundingBox.x / 100 - padding * boundingBox.width / 100) * img.width)
  const srcY = Math.max(0, (boundingBox.y / 100 - padding * boundingBox.height / 100) * img.height)
  const srcW = Math.min(img.width - srcX, (boundingBox.width / 100 * (1 + 2 * padding)) * img.width)
  const srcH = Math.min(img.height - srcY, (boundingBox.height / 100 * (1 + 2 * padding)) * img.height)

  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, 224, 224)
  const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.9)

  // Create face entry with pending status
  const faceId = crypto.randomUUID()
  const newFace: FaceItem = {
    id: faceId,
    boundingBox,
    croppedDataUrl,
    isAutoDetected: false,
    selectedPersonId: null,
    recognitionStatus: 'pending'
  }
  faces.value.push(newFace)
  drawCanvas()

  // Run recognition for this face
  const face = faces.value.find(f => f.id === faceId)
  if (face) {
    face.recognitionStatus = 'processing'

    try {
      const embedding = await faceService.generateEmbedding(croppedDataUrl)
      face.embedding = embedding

      const match = await faceService.findMatch(embedding)
      if (match) {
        face.suggestedPerson = match.person
        face.suggestedConfidence = match.confidence
        // Auto-select only if confidence is high enough
        if (match.confidence >= 0.55) {
          face.selectedPersonId = match.person.id ?? null
        }
      }

      face.recognitionStatus = 'done'
    } catch (e) {
      console.warn('Failed to generate embedding:', e)
      face.recognitionStatus = 'error'
    }
  }
}

// Remove face
const removeFace = (faceId: string) => {
  faces.value = faces.value.filter(f => f.id !== faceId)
  drawCanvas()
}

// Create new person
const createNewPerson = async () => {
  if (!newPersonName.value.trim()) return

  const nameParts = newPersonName.value.trim().split(' ')
  const firstName = nameParts[0]
  const lastName = nameParts.slice(1).join(' ') || nameParts[0]
  const personId = await personRepository.create({
    firstName,
    lastName,
    bio: '',
    anecdotes: []
  })

  const newPerson = await db.persons.get(personId)
  if (newPerson) {
    persons.value.push(newPerson)
  }

  newPersonName.value = ''
  showCreatePerson.value = false
}

// Create thumbnail blob
const createThumbnail = async (file: File, maxSize = 300): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let width = img.width
      let height = img.height

      if (width > height) {
        if (width > maxSize) {
          height = (height * maxSize) / width
          width = maxSize
        }
      } else {
        if (height > maxSize) {
          width = (width * maxSize) / height
          height = maxSize
        }
      }

      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, width, height)

      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob)
          else reject(new Error('Failed to create thumbnail'))
        },
        'image/jpeg',
        0.8
      )
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

// Convert data URL to Blob
const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => {
  const response = await fetch(dataUrl)
  return response.blob()
}

// Save photo and tags
const savePhotoAndTags = async () => {
  if (!imageFile.value || !imageElement.value) return

  isSaving.value = true

  try {
    // Create thumbnail
    const thumbnailBlob = await createThumbnail(imageFile.value)

    // Get image blob
    const imageBlob = imageFile.value

    // Create photo
    const photoId = await photoRepository.create({
      imageBlob,
      thumbnailBlob,
      originalFilename: imageFile.value.name,
      width: imageElement.value.naturalWidth,
      height: imageElement.value.naturalHeight
    })

    // Create tags for each assigned face
    for (const face of faces.value.filter(f => f.selectedPersonId)) {
      const croppedFaceBlob = await dataUrlToBlob(face.croppedDataUrl)

      const tagId = await tagRepository.create({
        personId: face.selectedPersonId!,
        photoId: photoId,
        x: face.boundingBox.x,
        y: face.boundingBox.y,
        width: face.boundingBox.width,
        height: face.boundingBox.height,
        croppedFaceBlob,
        autoDetected: face.isAutoDetected,
        confidence: face.suggestedConfidence
      })

      // Save embedding for recognition
      if (face.embedding && face.embedding.length > 0) {
        try {
          await faceService.saveEmbedding(face.selectedPersonId!, face.embedding, tagId)
        } catch (embeddingError) {
          console.warn('Failed to save embedding for face, continuing...', embeddingError)
        }
      }
    }

    // Reset workspace for new upload
    reset()
  } catch (error) {
    console.error('Failed to save:', error)
    alert('Failed to save photo and tags. Please try again.')
  } finally {
    isSaving.value = false
  }
}

// Reset
const reset = () => {
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value)
  }
  imageFile.value = null
  imageUrl.value = null
  imageElement.value = null
  faces.value = []
  currentRect.value = null
}

</script>

<template>
  <div class="h-screen flex flex-col bg-theme-primary overflow-hidden">
    <!-- Header -->
    <header class="flex-shrink-0 border-b border-theme bg-theme-secondary px-4 py-2 flex items-center justify-between">
      <h1 class="text-lg font-serif font-semibold text-theme-primary">Upload & Tag Faces</h1>
      <router-link to="/" class="text-sm text-theme-secondary hover:text-theme-primary transition-colors">
        Back to Tree
      </router-link>
    </header>

    <!-- Loading state -->
    <div v-if="isLoading" class="flex-1 flex items-center justify-center">
      <p class="text-theme-muted">Loading...</p>
    </div>

    <!-- Main content -->
    <div v-else class="flex-1 flex gap-4 p-4 overflow-hidden">
      <!-- Left sidebar -->
      <div class="w-72 flex-shrink-0 flex flex-col gap-3 overflow-y-auto">
        <!-- Threshold control -->
        <div v-if="imageElement" class="bg-theme-secondary border border-theme p-3">
          <label class="block text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">
            Detection Threshold
          </label>
          <div class="flex items-center gap-2">
            <input
              type="range"
              v-model.number="threshold"
              min="0.1"
              max="0.9"
              step="0.05"
              class="flex-1"
              :disabled="isDetectingFaces"
            />
            <span class="text-sm text-theme-secondary w-10">{{ threshold.toFixed(2) }}</span>
          </div>
          <button
            @click="redetectFaces"
            :disabled="isDetectingFaces"
            class="mt-2 w-full py-1.5 text-xs border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong disabled:opacity-50 transition-colors"
          >
            {{ isDetectingFaces ? detectionProgress : 'Re-detect Faces' }}
          </button>
        </div>

        <!-- Detected faces list -->
        <div v-if="imageElement" class="bg-theme-secondary border border-theme p-3 flex-1 overflow-y-auto">
          <label class="block text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">
            Detected Faces ({{ faces.length }})
          </label>

          <!-- Detection progress -->
          <div v-if="isDetectingFaces" class="flex items-center gap-2 text-xs text-theme-muted py-4">
            <div class="w-4 h-4 border-2 border-theme-muted border-t-transparent rounded-full animate-spin"></div>
            <span>{{ detectionProgress }}</span>
          </div>

          <!-- Recognition progress indicator -->
          <div v-if="isRecognizing && !isDetectingFaces" class="flex items-center gap-2 text-xs text-cyan-400 py-2 mb-2">
            <div class="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
            <span>Recognizing Faces... {{ recognitionProgress.current }}/{{ recognitionProgress.total }}</span>
          </div>

          <!-- No faces message -->
          <div v-if="!isDetectingFaces && faces.length === 0" class="text-xs text-theme-muted py-4 text-center">
            No faces detected.<br />
            Draw a rectangle to add manually.
          </div>

          <!-- Faces list -->
          <div v-if="!isDetectingFaces && faces.length > 0" class="space-y-3">
            <div
              v-for="(face, index) in faces"
              :key="face.id"
              class="border border-theme p-2 bg-theme-tertiary"
            >
              <div class="flex gap-2">
                <!-- Face thumbnail -->
                <img
                  :src="face.croppedDataUrl"
                  :alt="`Face ${index + 1}`"
                  class="w-14 h-14 object-cover rounded flex-shrink-0"
                />

                <div class="flex-1 min-w-0">
                  <!-- Header with badge and delete -->
                  <div class="flex items-center justify-between mb-1">
                    <div class="flex items-center gap-1">
                      <span
                        class="text-[10px] px-1.5 py-0.5 rounded"
                        :class="face.isAutoDetected
                          ? 'bg-green-900/30 text-green-400'
                          : 'bg-blue-900/30 text-blue-400'"
                      >
                        {{ face.isAutoDetected ? 'Detected' : 'Manual' }}
                      </span>
                      <!-- Recognition status indicator -->
                      <span v-if="face.recognitionStatus === 'processing'"
                            class="text-[10px] px-1.5 py-0.5 rounded bg-cyan-900/30 text-cyan-400 flex items-center gap-1">
                        <div class="w-2 h-2 border border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
                        Recognizing...
                      </span>
                      <span v-else-if="face.recognitionStatus === 'done'"
                            class="text-[10px] px-1 py-0.5 rounded bg-green-900/30 text-green-400">
                        ✓
                      </span>
                      <span v-else-if="face.recognitionStatus === 'pending'"
                            class="text-[10px] px-1.5 py-0.5 rounded bg-gray-900/30 text-gray-400">
                        Pending
                      </span>
                      <span v-else-if="face.recognitionStatus === 'error'"
                            class="text-[10px] px-1.5 py-0.5 rounded bg-red-900/30 text-red-400">
                        Error
                      </span>
                    </div>
                    <button
                      @click="removeFace(face.id)"
                      class="text-theme-muted hover:text-red-400 transition-colors"
                      title="Remove face"
                    >
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  <!-- AI suggestion with Accept/Reject (shown when AI matched but not yet confirmed by user, OR auto-selected) -->
                  <div
                    v-if="face.suggestedPerson && face.selectedPersonId === face.suggestedPerson.id && activeFaceSearch !== face.id"
                    class="flex items-center gap-1 mt-0.5"
                  >
                    <span class="text-xs text-theme-primary truncate flex-1">
                      {{ getDisplayName(face.suggestedPerson) }}
                    </span>
                    <span class="text-[10px] px-1 py-0.5 rounded bg-green-900/30 text-green-400 flex-shrink-0">
                      {{ ((face.suggestedConfidence || 0) * 100).toFixed(0) }}%
                    </span>
                    <button
                      @click="acceptSuggestion(face.id)"
                      class="text-green-400 hover:text-green-300 transition-colors flex-shrink-0"
                      title="Accept"
                    >
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </button>
                    <button
                      @click="rejectSuggestion(face.id)"
                      class="text-red-400 hover:text-red-300 transition-colors flex-shrink-0"
                      title="Reject"
                    >
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  <!-- AI suggestion NOT auto-selected (low confidence) - show as hint -->
                  <div
                    v-else-if="face.suggestedPerson && !face.selectedPersonId && activeFaceSearch !== face.id"
                    class="mt-0.5"
                  >
                    <div class="flex items-center gap-1 mb-1">
                      <span class="text-[10px] text-theme-muted truncate flex-1">
                        Maybe: {{ getDisplayName(face.suggestedPerson) }}
                        ({{ ((face.suggestedConfidence || 0) * 100).toFixed(0) }}%)
                      </span>
                      <button
                        @click="acceptSuggestion(face.id)"
                        class="text-green-400 hover:text-green-300 transition-colors flex-shrink-0"
                        title="Accept suggestion"
                      >
                        <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                        </svg>
                      </button>
                    </div>
                    <button
                      @click="openFaceSearch(face.id)"
                      class="w-full text-xs px-2 py-1 border border-theme bg-theme-tertiary text-theme-muted text-left hover:text-theme-primary hover:border-theme-strong transition-colors"
                    >
                      Search person...
                    </button>
                  </div>

                  <!-- User-selected person (not from AI) with clear button -->
                  <div
                    v-else-if="face.selectedPersonId && (!face.suggestedPerson || face.selectedPersonId !== face.suggestedPerson.id) && activeFaceSearch !== face.id"
                    class="flex items-center gap-1 mt-0.5"
                  >
                    <span class="text-xs text-theme-primary truncate flex-1">
                      {{ persons.find(p => p.id === face.selectedPersonId) ? getDisplayName(persons.find(p => p.id === face.selectedPersonId)!) : 'Unknown' }}
                    </span>
                    <button
                      @click="clearPersonAssignment(face.id)"
                      class="text-theme-muted hover:text-red-400 transition-colors flex-shrink-0"
                      title="Clear"
                    >
                      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  <!-- Search input (when active or no selection/suggestion) -->
                  <div v-else class="relative mt-0.5">
                    <input
                      v-if="activeFaceSearch === face.id"
                      type="text"
                      :value="getFaceSearchQuery(face.id)"
                      @input="setFaceSearchQuery(face.id, ($event.target as HTMLInputElement).value)"
                      @blur="handleSearchBlur"
                      @keydown.escape="closeFaceSearch"
                      placeholder="Type to search..."
                      class="w-full text-xs px-2 py-1 border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
                      autofocus
                    />
                    <button
                      v-else
                      @click="openFaceSearch(face.id)"
                      class="w-full text-xs px-2 py-1 border border-theme bg-theme-tertiary text-theme-muted text-left hover:text-theme-primary hover:border-theme-strong transition-colors"
                    >
                      Search person...
                    </button>

                    <!-- Search dropdown -->
                    <div
                      v-if="activeFaceSearch === face.id && getFaceSearchQuery(face.id).trim()"
                      class="absolute z-50 left-0 right-0 top-full mt-1 bg-theme-secondary border border-theme shadow-xl max-h-48 overflow-y-auto"
                    >
                      <!-- Same tree group -->
                      <template v-if="getSearchResults(face.id).sameTree?.length">
                        <div class="px-2 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium">
                          Same tree
                        </div>
                        <button
                          v-for="p in getSearchResults(face.id).sameTree"
                          :key="p.id"
                          @mousedown.prevent="selectPersonFromSearch(face.id, p.id!)"
                          class="w-full px-2 py-1.5 text-left text-xs text-theme-primary hover:bg-theme-tertiary transition-colors"
                        >
                          {{ getDisplayName(p) }}
                        </button>
                      </template>

                      <!-- Other trees group -->
                      <template v-if="getSearchResults(face.id).otherTrees?.length">
                        <div class="px-2 py-1 text-[10px] uppercase tracking-wider text-theme-muted bg-theme-tertiary/50 font-medium">
                          Other trees
                        </div>
                        <button
                          v-for="p in getSearchResults(face.id).otherTrees"
                          :key="p.id"
                          @mousedown.prevent="selectPersonFromSearch(face.id, p.id!)"
                          class="w-full px-2 py-1.5 text-left text-xs text-theme-primary hover:bg-theme-tertiary transition-colors"
                        >
                          {{ getDisplayName(p) }}
                        </button>
                      </template>

                      <!-- No results -->
                      <div
                        v-if="!getSearchResults(face.id).sameTree?.length && !getSearchResults(face.id).otherTrees?.length"
                        class="px-2 py-2 text-xs text-theme-muted text-center"
                      >
                        No matches
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Create new person -->
          <div class="mt-3 pt-3 border-t border-theme">
            <button
              v-if="!showCreatePerson"
              @click="showCreatePerson = true"
              class="w-full py-1.5 text-xs border border-dashed border-theme text-theme-muted hover:text-theme-primary hover:border-theme-strong transition-colors"
            >
              + Create New Person
            </button>
            <div v-else class="space-y-2">
              <input
                v-model="newPersonName"
                type="text"
                placeholder="Person name..."
                class="w-full text-xs px-2 py-1.5 border border-theme bg-theme-tertiary text-theme-primary"
                @keyup.enter="createNewPerson"
              />
              <div class="flex gap-2">
                <button
                  @click="createNewPerson"
                  :disabled="!newPersonName.trim()"
                  class="flex-1 py-1 text-xs bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50"
                >
                  Create
                </button>
                <button
                  @click="showCreatePerson = false; newPersonName = ''"
                  class="px-2 py-1 text-xs text-theme-muted hover:text-theme-primary"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Save button -->
        <div v-if="imageElement" class="bg-theme-secondary border border-theme p-3">
          <button
            @click="savePhotoAndTags"
            :disabled="!canSave"
            class="w-full py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          >
            {{ isSaving ? 'Saving...' : `Save Photo & ${taggedFacesCount} Tag${taggedFacesCount !== 1 ? 's' : ''}` }}
          </button>
          <p class="mt-1 text-[10px] text-theme-muted text-center">
            {{ taggedFacesCount }} of {{ faces.length }} faces tagged
          </p>
        </div>
      </div>

      <!-- Main area: Canvas -->
      <div class="flex-1 bg-theme-secondary border border-theme flex flex-col overflow-hidden">
        <div v-if="imageElement" class="flex-1 flex flex-col items-center justify-center p-4">
          <p class="text-xs text-theme-muted mb-2">Draw rectangle to add face manually</p>
          <canvas
            ref="canvasRef"
            :width="CANVAS_WIDTH"
            :height="CANVAS_HEIGHT"
            class="border border-theme cursor-crosshair max-w-full"
            @mousedown="handleCanvasMouseDown"
            @mousemove="handleCanvasMouseMove"
            @mouseup="handleCanvasMouseUp"
            @mouseleave="handleCanvasMouseUp"
          ></canvas>
        </div>

        <!-- Upload dropzone -->
        <div v-else class="flex-1 flex items-center justify-center p-8">
          <div
            @drop="handleDrop"
            @dragover="handleDragOver"
            class="w-full max-w-md border-2 border-dashed border-theme hover:border-theme-strong transition-colors p-8 text-center cursor-pointer"
            @click="($refs.fileInput as HTMLInputElement).click()"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-16 h-16 mx-auto text-theme-muted mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p class="text-theme-secondary mb-2">Drop an image here or click to upload</p>
            <p class="text-xs text-theme-muted">Supports JPG, PNG, WebP</p>
          </div>
          <input
            ref="fileInput"
            type="file"
            accept="image/*"
            class="hidden"
            @change="handleFileSelect"
          />
        </div>

        <!-- Change image button -->
        <div v-if="imageElement" class="p-2 border-t border-theme flex justify-end">
          <button
            @click="reset"
            class="text-xs text-theme-muted hover:text-theme-primary transition-colors"
          >
            Change image
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
