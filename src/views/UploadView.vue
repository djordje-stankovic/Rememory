<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { photoRepository } from '../db/repositories/PhotoRepository'
import { faceService, type FaceDetectionResult } from '../services/faceDetection'
import FaceDetectionResults from '../components/FaceDetectionResults.vue'

const router = useRouter()
const isDragging = ref(false)
const selectedFile = ref<File | null>(null)
const previewUrl = ref<string | null>(null)
const dateTaken = ref('')
const location = ref('')
const description = ref('')
const isUploading = ref(false)

// Face detection state
const savedPhotoId = ref<number | null>(null)
const isDetectingFaces = ref(false)
const detectionProgress = ref('')
const detectedFaces = ref<FaceDetectionResult[]>([])
const showFaceResults = ref(false)
const imageElement = ref<HTMLImageElement | null>(null)

const handleDragOver = (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = true
}

const handleDragLeave = () => {
  isDragging.value = false
}

const handleDrop = (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = false
  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    handleFile(files[0])
  }
}

const handleFileSelect = (e: Event) => {
  const target = e.target as HTMLInputElement
  if (target.files && target.files.length > 0) {
    handleFile(target.files[0])
  }
}

const handleFile = (file: File) => {
  if (!file.type.startsWith('image/')) {
    alert('Please select an image file')
    return
  }
  selectedFile.value = file
  previewUrl.value = URL.createObjectURL(file)
}

const createThumbnail = async (file: File): Promise<Blob> => {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const maxSize = 300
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
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.8)
    }
    img.src = URL.createObjectURL(file)
  })
}

const getImageDimensions = (file: File): Promise<{ width: number; height: number }> => {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      resolve({ width: img.width, height: img.height })
    }
    img.src = URL.createObjectURL(file)
  })
}

const handleUpload = async () => {
  if (!selectedFile.value) return

  isUploading.value = true
  try {
    const thumbnailBlob = await createThumbnail(selectedFile.value)
    const dimensions = await getImageDimensions(selectedFile.value)

    const photoId = await photoRepository.create({
      imageBlob: selectedFile.value,
      thumbnailBlob,
      originalFilename: selectedFile.value.name,
      dateTaken: dateTaken.value || undefined,
      location: location.value || undefined,
      description: description.value || undefined,
      width: dimensions.width,
      height: dimensions.height,
    })

    savedPhotoId.value = photoId
    isUploading.value = false

    // Run face detection
    await runFaceDetection()
  } catch (error) {
    console.error('Upload failed:', error)
    alert('Upload failed. Please try again.')
    isUploading.value = false
  }
}

const runFaceDetection = async () => {
  if (!previewUrl.value || !savedPhotoId.value) return

  isDetectingFaces.value = true

  try {
    // Create image element for detection
    const img = new Image()
    img.crossOrigin = 'anonymous'

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = reject
      img.src = previewUrl.value!
    })

    imageElement.value = img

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
      detectionProgress.value = ''
    } else {
      // No faces found, go directly to photo detail
      navigateToPhoto()
    }
  } catch (error) {
    console.error('Face detection failed:', error)
    // On error, just navigate to photo
    navigateToPhoto()
  } finally {
    isDetectingFaces.value = false
    detectionProgress.value = ''
  }
}

const handleFaceResultsClose = () => {
  showFaceResults.value = false
  navigateToPhoto()
}

const handleTagsCreated = () => {
  showFaceResults.value = false
  navigateToPhoto()
}

const navigateToPhoto = () => {
  if (savedPhotoId.value) {
    router.push({ name: 'photo-detail', params: { id: savedPhotoId.value } })
  }
}

const skipFaceDetection = () => {
  showFaceResults.value = false
  navigateToPhoto()
}

const clearSelection = () => {
  selectedFile.value = null
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = null
  }
  dateTaken.value = ''
  location.value = ''
  description.value = ''
}
</script>

<template>
  <div class="max-w-2xl">
    <h1 class="text-3xl font-serif font-semibold text-ink-900 mb-8">
      Upload Photo
    </h1>

    <div
      v-if="!selectedFile"
      @dragover="handleDragOver"
      @dragleave="handleDragLeave"
      @drop="handleDrop"
      :class="[
        'border-2 border-dashed p-12 text-center transition-colors cursor-pointer',
        isDragging ? 'border-ink-400 bg-ink-100' : 'border-ink-300 hover:border-ink-400'
      ]"
    >
      <input
        type="file"
        accept="image/*"
        @change="handleFileSelect"
        class="hidden"
        id="file-input"
      />
      <label for="file-input" class="cursor-pointer">
        <p class="text-ink-600 mb-2">
          Drag and drop an image here, or click to select
        </p>
        <p class="text-sm text-ink-500">
          Supports JPG, PNG, GIF, and other image formats
        </p>
      </label>
    </div>

    <div v-else class="space-y-6">
      <div class="relative">
        <img
          :src="previewUrl!"
          alt="Preview"
          class="max-w-full max-h-96 mx-auto"
        />
        <button
          @click="clearSelection"
          class="absolute top-2 right-2 w-8 h-8 bg-ink-900 text-white flex items-center justify-center hover:bg-ink-800"
        >
          ×
        </button>
      </div>

      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-ink-700 mb-1">
            Date Taken
          </label>
          <input
            v-model="dateTaken"
            type="date"
            class="w-full px-4 py-2 border border-ink-200 rounded-none focus:outline-none focus:border-ink-400"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-ink-700 mb-1">
            Location
          </label>
          <input
            v-model="location"
            type="text"
            placeholder="Where was this photo taken?"
            class="w-full px-4 py-2 border border-ink-200 rounded-none focus:outline-none focus:border-ink-400"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-ink-700 mb-1">
            Description
          </label>
          <textarea
            v-model="description"
            rows="3"
            placeholder="Add a description..."
            class="w-full px-4 py-2 border border-ink-200 rounded-none focus:outline-none focus:border-ink-400 resize-none"
          ></textarea>
        </div>
      </div>

      <div class="flex gap-4">
        <button
          @click="handleUpload"
          :disabled="isUploading || isDetectingFaces"
          class="px-6 py-3 bg-ink-900 text-white hover:bg-ink-800 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {{ isUploading ? 'Uploading...' : 'Upload Photo' }}
        </button>
        <button
          @click="clearSelection"
          :disabled="isUploading || isDetectingFaces"
          class="px-6 py-3 border border-ink-300 text-ink-700 hover:border-ink-400 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>

      <!-- Face Detection Progress -->
      <div v-if="isDetectingFaces" class="mt-6 p-4 bg-ink-100 border border-ink-200">
        <div class="flex items-center gap-3">
          <div class="w-5 h-5 border-2 border-ink-400 border-t-transparent rounded-full animate-spin"></div>
          <span class="text-ink-700">{{ detectionProgress || 'Analyzing photo...' }}</span>
        </div>
        <button
          @click="skipFaceDetection"
          class="mt-3 text-sm text-ink-500 hover:text-ink-700"
        >
          Skip face detection
        </button>
      </div>

      <!-- Face Detection Results -->
      <div v-if="showFaceResults && savedPhotoId" class="mt-6">
        <FaceDetectionResults
          :photo-id="savedPhotoId"
          :faces="detectedFaces"
          @close="handleFaceResultsClose"
          @tags-created="handleTagsCreated"
        />
      </div>
    </div>
  </div>
</template>
