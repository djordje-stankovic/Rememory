<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { personRepository } from '../db/repositories/PersonRepository'
import { tagRepository } from '../db/repositories/TagRepository'
import { useFamilyTree } from '../composables/useFamilyTree'
import { faceService } from '../services/faceDetection'
import type { Person } from '../types'
import { getDisplayName } from '../types'

const router = useRouter()
const { refresh: refreshFamilyTree } = useFamilyTree()

// State
const persons = ref<Person[]>([])
const selectedPersonId = ref<number | null>(null)
const isLoading = ref(true)
const isSaving = ref(false)

// Face detection state (finding faces)
const isDetectingFaces = ref(false)
const detectedFaces = ref<Array<{ x: number; y: number; width: number; height: number }>>([])

// Face recognition state (identifying who)
const isRecognizing = ref(false)
const suggestedPerson = ref<Person | null>(null)
const suggestedConfidence = ref<number>(0)
const recognitionRan = ref(false)

// Image state
const imageFile = ref<File | null>(null)
const imageUrl = ref<string | null>(null)
const imageElement = ref<HTMLImageElement | null>(null)

// Canvas refs
const canvasRef = ref<HTMLCanvasElement | null>(null)
const previewCanvasRef = ref<HTMLCanvasElement | null>(null)

// Crop state
const cropArea = ref({ x: 0, y: 0, size: 150 })
const isDragging = ref(false)
const isResizing = ref(false)
const dragStart = ref({ x: 0, y: 0 })

// Image dimensions on canvas
const imageOnCanvas = ref({ x: 0, y: 0, width: 0, height: 0 })

// Canvas size
const CANVAS_WIDTH = 500
const CANVAS_HEIGHT = 400
const PREVIEW_SIZE = 120
const MIN_CROP_SIZE = 50
const MAX_CROP_SIZE = 300

onMounted(async () => {
  persons.value = await personRepository.getAll()
  isLoading.value = false
})

// Clean up blob URL on unmount
onUnmounted(() => {
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value)
  }
})

const selectedPerson = computed(() => {
  return persons.value.find(p => p.id === selectedPersonId.value)
})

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
  // Clean up previous URL
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value)
  }

  imageFile.value = file
  imageUrl.value = URL.createObjectURL(file)

  const img = new Image()
  img.onload = async () => {
    imageElement.value = img
    // Wait for Vue to render the canvas element
    await nextTick()
    // Initialize crop area centered
    const centerX = CANVAS_WIDTH / 2 - cropArea.value.size / 2
    const centerY = CANVAS_HEIGHT / 2 - cropArea.value.size / 2
    cropArea.value = { x: centerX, y: centerY, size: 150 }
    drawCanvas()
    updatePreview()
    // Run face detection on initial load
    await runFaceDetection()
  }
  img.src = imageUrl.value
}

// Detect faces in the uploaded image
const runFaceDetection = async () => {
  if (!imageElement.value) return

  isDetectingFaces.value = true
  detectedFaces.value = []

  try {
    const faces = await faceService.detectFaces(imageElement.value)

    // Convert face bounding boxes to canvas coordinates
    detectedFaces.value = faces.map(face => ({
      x: face.boundingBox.x,
      y: face.boundingBox.y,
      width: face.boundingBox.width,
      height: face.boundingBox.height
    }))

    // If faces detected, auto-center crop on the first face
    if (detectedFaces.value.length > 0) {
      selectDetectedFace(0)
    }

    drawCanvas()
  } catch (error) {
    console.warn('Face detection failed:', error)
  } finally {
    isDetectingFaces.value = false
  }
}

// Center crop on a detected face
const selectDetectedFace = (index: number) => {
  const face = detectedFaces.value[index]
  if (!face || !imageOnCanvas.value.width) return

  // Convert face percentage coordinates to canvas coordinates
  const faceCanvasX = imageOnCanvas.value.x + (face.x / 100) * imageOnCanvas.value.width
  const faceCanvasY = imageOnCanvas.value.y + (face.y / 100) * imageOnCanvas.value.height
  const faceCanvasWidth = (face.width / 100) * imageOnCanvas.value.width
  const faceCanvasHeight = (face.height / 100) * imageOnCanvas.value.height

  // Set crop size to fit the face (with some margin)
  const faceSize = Math.max(faceCanvasWidth, faceCanvasHeight) * 1.3
  const newSize = Math.min(MAX_CROP_SIZE, Math.max(MIN_CROP_SIZE, faceSize))

  // Center crop on face
  const centerX = faceCanvasX + faceCanvasWidth / 2
  const centerY = faceCanvasY + faceCanvasHeight / 2

  cropArea.value = {
    x: Math.max(0, Math.min(CANVAS_WIDTH - newSize, centerX - newSize / 2)),
    y: Math.max(0, Math.min(CANVAS_HEIGHT - newSize, centerY - newSize / 2)),
    size: newSize
  }

  drawCanvas()
  updatePreview()
  // Run recognition after selecting face
  scheduleRecognition()
}

// Draw main canvas with image and crop overlay
const drawCanvas = () => {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  const img = imageElement.value

  if (!canvas || !ctx || !img) return

  // Clear canvas
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Calculate image dimensions to fit canvas while maintaining aspect ratio
  const imgAspect = img.width / img.height
  const canvasAspect = CANVAS_WIDTH / CANVAS_HEIGHT

  let drawWidth, drawHeight, drawX, drawY

  if (imgAspect > canvasAspect) {
    // Image is wider than canvas
    drawWidth = CANVAS_WIDTH
    drawHeight = CANVAS_WIDTH / imgAspect
    drawX = 0
    drawY = (CANVAS_HEIGHT - drawHeight) / 2
  } else {
    // Image is taller than canvas
    drawHeight = CANVAS_HEIGHT
    drawWidth = CANVAS_HEIGHT * imgAspect
    drawX = (CANVAS_WIDTH - drawWidth) / 2
    drawY = 0
  }

  imageOnCanvas.value = { x: drawX, y: drawY, width: drawWidth, height: drawHeight }

  // Draw image
  ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight)

  // Draw semi-transparent overlay outside crop area
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Clear the crop area (make it visible)
  ctx.save()
  ctx.beginPath()
  ctx.arc(
    cropArea.value.x + cropArea.value.size / 2,
    cropArea.value.y + cropArea.value.size / 2,
    cropArea.value.size / 2,
    0,
    Math.PI * 2
  )
  ctx.clip()
  ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight)
  ctx.restore()

  // Draw crop circle border
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(
    cropArea.value.x + cropArea.value.size / 2,
    cropArea.value.y + cropArea.value.size / 2,
    cropArea.value.size / 2,
    0,
    Math.PI * 2
  )
  ctx.stroke()

  // Draw resize handle (bottom-right corner area)
  const handleX = cropArea.value.x + cropArea.value.size - 10
  const handleY = cropArea.value.y + cropArea.value.size - 10
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(handleX, handleY, 12, 12)
  ctx.strokeStyle = '#000000'
  ctx.lineWidth = 1
  ctx.strokeRect(handleX, handleY, 12, 12)

  // Draw detected face bounding boxes
  if (detectedFaces.value.length > 0) {
    ctx.strokeStyle = '#00ff00'
    ctx.lineWidth = 2
    ctx.setLineDash([5, 5])

    for (const face of detectedFaces.value) {
      const faceX = drawX + (face.x / 100) * drawWidth
      const faceY = drawY + (face.y / 100) * drawHeight
      const faceW = (face.width / 100) * drawWidth
      const faceH = (face.height / 100) * drawHeight

      ctx.strokeRect(faceX, faceY, faceW, faceH)
    }

    ctx.setLineDash([])
  }
}

// Update preview canvas
const updatePreview = () => {
  const canvas = previewCanvasRef.value
  const ctx = canvas?.getContext('2d')
  const img = imageElement.value

  if (!canvas || !ctx || !img) return

  // Clear canvas
  ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE)

  // Calculate source coordinates on original image
  const scaleX = img.width / imageOnCanvas.value.width
  const scaleY = img.height / imageOnCanvas.value.height

  const srcX = (cropArea.value.x - imageOnCanvas.value.x) * scaleX
  const srcY = (cropArea.value.y - imageOnCanvas.value.y) * scaleY
  const srcSize = cropArea.value.size * scaleX

  // Draw circular preview
  ctx.save()
  ctx.beginPath()
  ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE)
  ctx.restore()

  // Draw border
  ctx.strokeStyle = 'var(--border-color)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, PREVIEW_SIZE / 2 - 1, 0, Math.PI * 2)
  ctx.stroke()
}

// Redraw when crop area changes
watch(cropArea, () => {
  drawCanvas()
  updatePreview()
}, { deep: true })

// Debounce timer for recognition
let recognitionTimeout: ReturnType<typeof setTimeout> | null = null

// Run face recognition on the cropped area to suggest person
const runRecognition = async () => {
  if (!imageElement.value || !previewCanvasRef.value) return

  isRecognizing.value = true
  suggestedPerson.value = null
  suggestedConfidence.value = 0
  recognitionRan.value = false

  try {
    // Create a 224x224 canvas from the cropped area for the model
    const img = imageElement.value
    const scaleX = img.width / imageOnCanvas.value.width
    const scaleY = img.height / imageOnCanvas.value.height

    const srcX = (cropArea.value.x - imageOnCanvas.value.x) * scaleX
    const srcY = (cropArea.value.y - imageOnCanvas.value.y) * scaleY
    const srcSize = cropArea.value.size * scaleX

    const recognitionCanvas = document.createElement('canvas')
    recognitionCanvas.width = 224
    recognitionCanvas.height = 224
    const recognitionCtx = recognitionCanvas.getContext('2d')!
    recognitionCtx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, 224, 224)

    // Generate embedding and find match
    const embedding = await faceService.generateEmbedding(recognitionCanvas)
    const match = await faceService.findMatch(embedding)

    if (match) {
      suggestedPerson.value = match.person
      suggestedConfidence.value = match.confidence
      // Auto-select the suggested person
      selectedPersonId.value = match.person.id!
    }
    recognitionRan.value = true
  } catch (error) {
    console.warn('Face recognition failed:', error)
    recognitionRan.value = true
  } finally {
    isRecognizing.value = false
  }
}

// Trigger recognition when crop area changes (debounced)
const scheduleRecognition = () => {
  if (recognitionTimeout) clearTimeout(recognitionTimeout)
  recognitionTimeout = setTimeout(() => {
    runRecognition()
  }, 500) // Wait 500ms after user stops adjusting
}

// Mouse event handlers for cropping
const handleCanvasMouseDown = (event: MouseEvent) => {
  const canvas = canvasRef.value
  if (!canvas || !imageElement.value) return

  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.left) * (CANVAS_WIDTH / rect.width)
  const y = (event.clientY - rect.top) * (CANVAS_HEIGHT / rect.height)

  // Check if clicking on resize handle
  const handleX = cropArea.value.x + cropArea.value.size - 10
  const handleY = cropArea.value.y + cropArea.value.size - 10
  if (x >= handleX && x <= handleX + 12 && y >= handleY && y <= handleY + 12) {
    isResizing.value = true
    dragStart.value = { x, y }
    return
  }

  // Check if clicking inside crop circle
  const centerX = cropArea.value.x + cropArea.value.size / 2
  const centerY = cropArea.value.y + cropArea.value.size / 2
  const distance = Math.sqrt(Math.pow(x - centerX, 2) + Math.pow(y - centerY, 2))

  if (distance <= cropArea.value.size / 2) {
    isDragging.value = true
    dragStart.value = { x: x - cropArea.value.x, y: y - cropArea.value.y }
  }
}

const handleCanvasMouseMove = (event: MouseEvent) => {
  if (!isDragging.value && !isResizing.value) return

  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.left) * (CANVAS_WIDTH / rect.width)
  const y = (event.clientY - rect.top) * (CANVAS_HEIGHT / rect.height)

  if (isDragging.value) {
    let newX = x - dragStart.value.x
    let newY = y - dragStart.value.y

    // Constrain to canvas bounds
    newX = Math.max(0, Math.min(CANVAS_WIDTH - cropArea.value.size, newX))
    newY = Math.max(0, Math.min(CANVAS_HEIGHT - cropArea.value.size, newY))

    cropArea.value.x = newX
    cropArea.value.y = newY
  } else if (isResizing.value) {
    const dx = x - dragStart.value.x
    const dy = y - dragStart.value.y
    const delta = Math.max(dx, dy)

    let newSize = cropArea.value.size + delta
    newSize = Math.max(MIN_CROP_SIZE, Math.min(MAX_CROP_SIZE, newSize))

    // Ensure crop area stays within canvas
    if (cropArea.value.x + newSize <= CANVAS_WIDTH && cropArea.value.y + newSize <= CANVAS_HEIGHT) {
      cropArea.value.size = newSize
    }

    dragStart.value = { x, y }
  }
}

const handleCanvasMouseUp = () => {
  const wasInteracting = isDragging.value || isResizing.value
  isDragging.value = false
  isResizing.value = false

  // Trigger recognition when user finishes adjusting crop
  if (wasInteracting) {
    scheduleRecognition()
  }
}

// Save profile picture
const saveProfilePicture = async () => {
  if (!selectedPersonId.value || !imageElement.value) return

  isSaving.value = true

  try {
    // Create a canvas to crop the image at original resolution
    const img = imageElement.value
    const scaleX = img.width / imageOnCanvas.value.width
    const scaleY = img.height / imageOnCanvas.value.height

    const srcX = (cropArea.value.x - imageOnCanvas.value.x) * scaleX
    const srcY = (cropArea.value.y - imageOnCanvas.value.y) * scaleY
    const srcSize = cropArea.value.size * scaleX

    // Create output canvas (square, reasonable size for profile pic)
    const outputSize = 200
    const outputCanvas = document.createElement('canvas')
    outputCanvas.width = outputSize
    outputCanvas.height = outputSize
    const outputCtx = outputCanvas.getContext('2d')!

    // Draw cropped image
    outputCtx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, outputSize, outputSize)

    // Convert to blob
    const blob = await new Promise<Blob>((resolve, reject) => {
      outputCanvas.toBlob(
        (b) => {
          if (b) resolve(b)
          else reject(new Error('Failed to create blob'))
        },
        'image/jpeg',
        0.9
      )
    })

    // Create a tag entry for the profile picture
    // We use photoId: 0 as a special marker for standalone profile pictures
    const tagId = await tagRepository.create({
      personId: selectedPersonId.value,
      photoId: 0, // Special marker for profile-only pictures
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      croppedFaceBlob: blob,
    })

    // Update person's profilePictureTagId
    await personRepository.update(selectedPersonId.value, {
      profilePictureTagId: tagId,
    })

    // Generate and save face embedding for recognition
    try {
      // Create a 224x224 canvas for the embedding model
      const embeddingCanvas = document.createElement('canvas')
      embeddingCanvas.width = 224
      embeddingCanvas.height = 224
      const embeddingCtx = embeddingCanvas.getContext('2d')!
      embeddingCtx.drawImage(outputCanvas, 0, 0, outputSize, outputSize, 0, 0, 224, 224)

      const embedding = await faceService.generateEmbedding(embeddingCanvas)
      await faceService.saveEmbedding(selectedPersonId.value, embedding, tagId)
      console.log('Face embedding saved for recognition')
    } catch (embeddingError) {
      // Embedding generation is optional - don't fail the whole operation
      console.warn('Could not generate face embedding:', embeddingError)
    }

    // Refresh family tree to update profile pictures
    await refreshFamilyTree()

    alert('Profile picture saved successfully!')

    // Navigate back to home
    router.push({ name: 'home' })
  } catch (error) {
    console.error('Failed to save profile picture:', error)
    alert('Failed to save profile picture. Please try again.')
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
  cropArea.value = { x: 0, y: 0, size: 150 }
}
</script>

<template>
  <div class="h-screen flex flex-col bg-theme-primary overflow-hidden">
    <!-- Compact Header -->
    <header class="flex-shrink-0 border-b border-theme bg-theme-secondary px-4 py-2 flex items-center justify-between">
      <h1 class="text-lg font-serif font-semibold text-theme-primary">Profile Picture</h1>
      <router-link
        to="/"
        class="text-sm text-theme-secondary hover:text-theme-primary transition-colors"
      >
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
      <div class="w-64 flex-shrink-0 flex flex-col gap-4">
        <!-- Upload area (always visible) -->
        <div class="bg-theme-secondary border border-theme p-3">
          <label class="block text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Image</label>

          <div v-if="!imageElement">
            <div
              @drop="handleDrop"
              @dragover="handleDragOver"
              class="border-2 border-dashed border-theme hover:border-theme-strong transition-colors p-4 text-center cursor-pointer"
              @click="($refs.fileInput as HTMLInputElement).click()"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="w-8 h-8 mx-auto text-theme-muted mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p class="text-xs text-theme-secondary">Drop image or click</p>
            </div>
            <input
              ref="fileInput"
              type="file"
              accept="image/*"
              class="hidden"
              @change="handleFileSelect"
            />
          </div>

          <div v-else class="space-y-3">
            <button
              @click="reset"
              class="text-xs text-theme-muted hover:text-theme-primary transition-colors"
            >
              Change image
            </button>

            <!-- Preview -->
            <div class="flex flex-col items-center gap-2 pt-2 border-t border-theme">
              <span class="text-xs text-theme-muted">Preview</span>
              <canvas
                ref="previewCanvasRef"
                :width="PREVIEW_SIZE"
                :height="PREVIEW_SIZE"
                class="rounded-full"
              ></canvas>
            </div>
          </div>
        </div>

        <!-- Face detection status (shown after image is loaded) -->
        <div v-if="imageElement" class="bg-theme-secondary border border-theme p-3">
          <label class="block text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Detected Faces</label>

          <!-- Face detection loading -->
          <div v-if="isDetectingFaces" class="flex items-center gap-2 mb-2 text-xs text-theme-muted">
            <div class="w-3 h-3 border-2 border-theme-muted border-t-transparent rounded-full animate-spin"></div>
            <span>Detecting faces...</span>
          </div>

          <!-- Detected faces list -->
          <div v-else-if="detectedFaces.length > 0" class="mb-3">
            <p class="text-xs text-theme-secondary mb-2">
              {{ detectedFaces.length }} face{{ detectedFaces.length !== 1 ? 's' : '' }} found
            </p>
            <div class="flex flex-wrap gap-1">
              <button
                v-for="(_face, index) in detectedFaces"
                :key="index"
                @click="selectDetectedFace(index)"
                class="px-2 py-1 text-xs border border-green-600 text-green-400 hover:bg-green-900/30 transition-colors"
              >
                Face {{ index + 1 }}
              </button>
            </div>
          </div>

          <!-- No faces detected -->
          <div v-else class="mb-3 p-2 bg-yellow-900/20 border border-yellow-700 rounded">
            <p class="text-xs text-yellow-400">
              No faces detected - position crop manually
            </p>
          </div>
        </div>

        <!-- Person selector (shown after image is loaded) -->
        <div v-if="imageElement" class="bg-theme-secondary border border-theme p-3">
          <label class="block text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Person</label>

          <!-- Recognition status -->
          <div v-if="isRecognizing" class="flex items-center gap-2 mb-2 text-xs text-theme-muted">
            <div class="w-3 h-3 border-2 border-theme-muted border-t-transparent rounded-full animate-spin"></div>
            <span>Recognizing face...</span>
          </div>

          <!-- Suggested match -->
          <div v-else-if="suggestedPerson" class="mb-2 p-2 bg-green-900/20 border border-green-700 rounded">
            <p class="text-xs text-green-400">
              Recognized: <strong>{{ getDisplayName(suggestedPerson) }}</strong>
              <span class="text-green-600">({{ (suggestedConfidence * 100).toFixed(0) }}% match)</span>
            </p>
          </div>

          <!-- No match found -->
          <div v-else-if="recognitionRan" class="mb-2 p-2 bg-yellow-900/20 border border-yellow-700 rounded">
            <p class="text-xs text-yellow-400">
              No match found - select person manually
            </p>
          </div>

          <select
            v-model="selectedPersonId"
            class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
          >
            <option :value="null">Select person...</option>
            <option v-for="p in persons" :key="p.id" :value="p.id">
              {{ getDisplayName(p) }}
            </option>
          </select>
          <p v-if="selectedPerson?.profilePictureTagId" class="mt-1 text-xs text-theme-muted">
            Has existing picture
          </p>

          <!-- Save button -->
          <div class="pt-3 mt-3 border-t border-theme">
            <button
              @click="saveProfilePicture"
              :disabled="isSaving || !selectedPersonId || isRecognizing || isDetectingFaces"
              class="w-full py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
            >
              {{ isSaving ? 'Saving...' : 'Save' }}
            </button>
            <p v-if="selectedPerson" class="mt-2 text-xs text-theme-muted text-center">
              for {{ getDisplayName(selectedPerson) }}
            </p>
            <p v-else class="mt-2 text-xs text-theme-muted text-center">
              Select a person to save
            </p>
          </div>
        </div>
      </div>

      <!-- Main area: Crop canvas -->
      <div class="flex-1 bg-theme-secondary border border-theme flex items-center justify-center overflow-hidden">
        <div v-if="imageElement" class="relative">
          <p class="absolute -top-6 left-0 text-xs text-theme-muted">Drag circle to position, corner to resize</p>
          <canvas
            ref="canvasRef"
            :width="CANVAS_WIDTH"
            :height="CANVAS_HEIGHT"
            class="border border-theme cursor-move"
            @mousedown="handleCanvasMouseDown"
            @mousemove="handleCanvasMouseMove"
            @mouseup="handleCanvasMouseUp"
            @mouseleave="handleCanvasMouseUp"
          ></canvas>
        </div>
        <div v-else class="text-center text-theme-muted">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-16 h-16 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <p class="text-sm">Upload an image to get started</p>
        </div>
      </div>
    </div>
  </div>
</template>
