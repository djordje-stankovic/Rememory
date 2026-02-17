<script setup lang="ts">
import { ref, computed } from 'vue'
import { faceService, type FaceDetectionResult } from '../services/faceDetection'

interface TestImage {
  id: string
  file: File
  dataUrl: string
  results: FaceDetectionResult[]
  processingTime: number
  isProcessing: boolean
  error?: string
}

// State
const testImages = ref<TestImage[]>([])
const isDragging = ref(false)
const isProcessingAll = ref(false)
const selectedImageId = ref<string | null>(null)

// Parameters
const detectionThreshold = ref(faceService.getDetectionThreshold())

// Stats
const totalFaces = computed(() => testImages.value.reduce((sum, img) => sum + img.results.length, 0))
const avgProcessingTime = computed(() => {
  const processed = testImages.value.filter(img => img.processingTime > 0)
  if (processed.length === 0) return 0
  return Math.round(processed.reduce((sum, img) => sum + img.processingTime, 0) / processed.length)
})

// Selected image for detail view
const selectedImage = computed(() => testImages.value.find(img => img.id === selectedImageId.value))

// Handle drag events
const handleDragOver = (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = true
}

const handleDragLeave = () => {
  isDragging.value = false
}

const handleDrop = async (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = false

  const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'))
  await addImages(files)
}

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files || []).filter(f => f.type.startsWith('image/'))
  await addImages(files)
  input.value = ''
}

const addImages = async (files: File[]) => {
  for (const file of files) {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const dataUrl = await readFileAsDataUrl(file)

    testImages.value.push({
      id,
      file,
      dataUrl,
      results: [],
      processingTime: 0,
      isProcessing: false
    })
  }
}

const readFileAsDataUrl = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// Process single image
const processImage = async (testImage: TestImage) => {
  testImage.isProcessing = true
  testImage.error = undefined

  try {
    // Update service thresholds
    await faceService.setDetectionThreshold(detectionThreshold.value)

    const img = new Image()
    img.src = testImage.dataUrl

    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = reject
    })

    const startTime = performance.now()
    testImage.results = await faceService.detectFaces(img)
    testImage.processingTime = Math.round(performance.now() - startTime)
  } catch (error) {
    testImage.error = error instanceof Error ? error.message : 'Detection failed'
    testImage.results = []
  } finally {
    testImage.isProcessing = false
  }
}

// Process all images
const processAllImages = async () => {
  isProcessingAll.value = true

  for (const testImage of testImages.value) {
    await processImage(testImage)
  }

  isProcessingAll.value = false
}

// Re-process all with new parameters
const reprocessAll = async () => {
  // Clear previous results
  testImages.value.forEach(img => {
    img.results = []
    img.processingTime = 0
  })
  await processAllImages()
}

// Remove image
const removeImage = (id: string) => {
  const idx = testImages.value.findIndex(img => img.id === id)
  if (idx >= 0) {
    testImages.value.splice(idx, 1)
  }
  if (selectedImageId.value === id) {
    selectedImageId.value = null
  }
}

// Clear all
const clearAll = () => {
  testImages.value = []
  selectedImageId.value = null
}

// Update thresholds
const updateDetectionThreshold = (value: number) => {
  detectionThreshold.value = value
  faceService.setDetectionThreshold(value)
}

// Keypoint color mapping
const keypointColor = (name?: string): string => {
  switch (name) {
    case 'rightEye':
    case 'leftEye':
      return '#3b82f6'  // blue
    case 'noseTip':
      return '#eab308'  // yellow
    case 'mouth':
      return '#ef4444'  // red
    case 'rightEar':
    case 'leftEar':
      return '#a855f7'  // purple
    default:
      return '#ffffff'
  }
}
</script>

<template>
  <div class="min-h-screen bg-theme-primary p-6">
    <div class="max-w-7xl mx-auto">
      <!-- Header -->
      <div class="mb-6">
        <h1 class="text-2xl font-serif font-semibold text-theme-primary mb-2">Face Detection Test</h1>
        <p class="text-theme-muted text-sm">Drag & drop images to test face detection with different parameters</p>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <!-- Left Panel: Controls -->
        <div class="lg:col-span-1 space-y-4">
          <!-- Model Info -->
          <div class="bg-theme-secondary border border-theme rounded-lg p-4">
            <h3 class="text-sm font-medium text-theme-primary mb-3">Detection Model</h3>
            <div class="px-3 py-2 text-sm bg-theme-tertiary border border-theme rounded text-theme-primary">
              MediaPipe BlazeFace
            </div>
            <p class="text-xs text-theme-muted mt-2">
              Short-range, ~200KB, 6 keypoints, WebGL accelerated
            </p>
          </div>

          <!-- Detection Threshold -->
          <div class="bg-theme-secondary border border-theme rounded-lg p-4">
            <div class="flex justify-between items-center mb-2">
              <h3 class="text-sm font-medium text-theme-primary">Detection Threshold</h3>
              <span class="text-sm font-mono text-[var(--accent-bg)]">{{ detectionThreshold.toFixed(2) }}</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="0.99"
              step="0.01"
              :value="detectionThreshold"
              @input="updateDetectionThreshold(parseFloat(($event.target as HTMLInputElement).value))"
              class="w-full accent-[var(--accent-bg)]"
            />
            <p class="text-xs text-theme-muted mt-2">
              Minimum confidence score for face detection
            </p>
          </div>

          <!-- Actions -->
          <div class="bg-theme-secondary border border-theme rounded-lg p-4 space-y-2">
            <button
              @click="reprocessAll"
              :disabled="testImages.length === 0 || isProcessingAll"
              class="w-full px-4 py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded
                     hover:opacity-90 disabled:opacity-50 transition-colors text-sm font-medium"
            >
              {{ isProcessingAll ? 'Processing...' : 'Re-detect All' }}
            </button>
            <button
              @click="clearAll"
              :disabled="testImages.length === 0"
              class="w-full px-4 py-2 bg-theme-tertiary text-theme-secondary rounded
                     hover:text-theme-primary disabled:opacity-50 transition-colors text-sm"
            >
              Clear All
            </button>
          </div>

          <!-- Stats -->
          <div class="bg-theme-secondary border border-theme rounded-lg p-4">
            <h3 class="text-sm font-medium text-theme-primary mb-3">Statistics</h3>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-theme-muted">Images:</span>
                <span class="text-theme-primary font-medium">{{ testImages.length }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-theme-muted">Total Faces:</span>
                <span class="text-theme-primary font-medium">{{ totalFaces }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-theme-muted">Avg. Time:</span>
                <span class="text-theme-primary font-medium">{{ avgProcessingTime }}ms</span>
              </div>
            </div>
          </div>

          <!-- Legend -->
          <div class="bg-theme-secondary border border-theme rounded-lg p-4">
            <h3 class="text-sm font-medium text-theme-primary mb-3">Landmarks</h3>
            <div class="space-y-1.5 text-xs">
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span>
                <span class="text-theme-muted">Eyes</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-yellow-500 inline-block"></span>
                <span class="text-theme-muted">Nose</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span>
                <span class="text-theme-muted">Mouth</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block"></span>
                <span class="text-theme-muted">Ears</span>
              </div>
            </div>
          </div>

          <!-- Back button -->
          <router-link
            to="/"
            class="block w-full px-4 py-3 bg-theme-tertiary text-theme-primary text-center rounded-lg
                   hover:bg-theme-secondary border border-theme transition-colors font-medium"
          >
            &larr; Back to Family Tree
          </router-link>
        </div>

        <!-- Right Panel: Images -->
        <div class="lg:col-span-3">
          <!-- Drop Zone -->
          <div
            @dragover="handleDragOver"
            @dragleave="handleDragLeave"
            @drop="handleDrop"
            :class="[
              'border-2 border-dashed rounded-lg p-8 mb-6 text-center transition-colors',
              isDragging
                ? 'border-[var(--accent-bg)] bg-[var(--accent-bg)]/10'
                : 'border-theme hover:border-theme-strong'
            ]"
          >
            <input
              type="file"
              accept="image/*"
              multiple
              @change="handleFileSelect"
              class="hidden"
              id="file-input"
            />
            <label for="file-input" class="cursor-pointer">
              <svg class="w-12 h-12 mx-auto mb-4 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p class="text-theme-secondary mb-1">Drop images here or click to select</p>
              <p class="text-xs text-theme-muted">Supports JPG, PNG, WebP</p>
            </label>
          </div>

          <!-- Image List (rows with scroll) -->
          <div v-if="testImages.length > 0" class="space-y-4 max-h-[calc(100vh-200px)] overflow-y-auto pr-2">
            <div
              v-for="testImage in testImages"
              :key="testImage.id"
              @click="selectedImageId = testImage.id"
              :class="[
                'flex gap-4 bg-theme-secondary border rounded-lg overflow-hidden cursor-pointer transition-all p-3',
                selectedImageId === testImage.id ? 'border-[var(--accent-bg)] ring-2 ring-[var(--accent-bg)]' : 'border-theme hover:border-theme-strong'
              ]"
            >
              <!-- Image with overlays (preserve aspect ratio) -->
              <div class="relative flex-shrink-0 inline-block">
                <img
                  :src="testImage.dataUrl"
                  :alt="testImage.file.name"
                  class="block max-h-[250px] w-auto rounded"
                />

                <!-- Face boxes + landmarks overlay -->
                <svg
                  v-if="testImage.results.length > 0"
                  class="absolute top-0 left-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <g v-for="(face, idx) in testImage.results" :key="idx">
                    <rect
                      :x="face.boundingBox.x"
                      :y="face.boundingBox.y"
                      :width="face.boundingBox.width"
                      :height="face.boundingBox.height"
                      fill="none"
                      stroke="#22c55e"
                      stroke-width="0.5"
                    />
                    <text
                      :x="face.boundingBox.x + face.boundingBox.width / 2"
                      :y="face.boundingBox.y - 1"
                      fill="#22c55e"
                      font-size="3"
                      text-anchor="middle"
                    >
                      {{ idx + 1 }}
                    </text>
                    <!-- Keypoint dots -->
                    <template v-if="face.keypoints">
                      <circle
                        v-for="(kp, ki) in face.keypoints"
                        :key="'kp'+ki"
                        :cx="kp.x"
                        :cy="kp.y"
                        r="0.6"
                        :fill="keypointColor(kp.name)"
                      />
                      <!-- Eye-to-eye line -->
                      <line
                        v-if="face.keypoints.length >= 2"
                        :x1="face.keypoints[0].x"
                        :y1="face.keypoints[0].y"
                        :x2="face.keypoints[1].x"
                        :y2="face.keypoints[1].y"
                        stroke="#3b82f6"
                        stroke-width="0.2"
                        stroke-dasharray="0.5,0.3"
                        opacity="0.7"
                      />
                    </template>
                  </g>
                </svg>

                <!-- Processing overlay -->
                <div
                  v-if="testImage.isProcessing"
                  class="absolute inset-0 bg-black/50 flex items-center justify-center rounded"
                >
                  <div class="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                </div>

                <!-- Error overlay -->
                <div
                  v-if="testImage.error"
                  class="absolute inset-0 bg-red-500/20 flex items-center justify-center rounded"
                >
                  <span class="text-red-400 text-xs px-2 text-center">{{ testImage.error }}</span>
                </div>
              </div>

              <!-- Stats panel (right side) -->
              <div class="flex-1 flex flex-col justify-between min-w-0">
                <div>
                  <h4 class="text-sm font-medium text-theme-primary truncate mb-2">
                    {{ testImage.file.name }}
                  </h4>
                  <div class="space-y-1 text-sm">
                    <div class="flex items-center gap-2">
                      <span class="text-theme-muted">Faces:</span>
                      <span class="text-theme-primary font-semibold text-lg">{{ testImage.results.length }}</span>
                    </div>
                    <div v-if="testImage.processingTime > 0" class="flex items-center gap-2">
                      <span class="text-theme-muted">Time:</span>
                      <span class="text-theme-primary">{{ testImage.processingTime }}ms</span>
                    </div>
                  </div>
                </div>

                <!-- Remove button -->
                <button
                  @click.stop="removeImage(testImage.id)"
                  class="self-start mt-2 px-3 py-1 text-xs text-red-400 hover:text-red-300
                         hover:bg-red-500/10 rounded transition-colors"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>

          <!-- Empty state -->
          <div v-else class="text-center py-12 text-theme-muted">
            <p>No images added yet. Drop some images above to start testing.</p>
          </div>
        </div>
      </div>

      <!-- Detail Modal -->
      <Teleport to="body">
        <div
          v-if="selectedImage"
          class="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
          @click.self="selectedImageId = null"
        >
          <div class="bg-theme-secondary rounded-lg max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <!-- Modal Header -->
            <div class="p-4 border-b border-theme flex items-center justify-between">
              <div>
                <h3 class="font-medium text-theme-primary">{{ selectedImage.file.name }}</h3>
                <p class="text-sm text-theme-muted">
                  {{ selectedImage.results.length }} faces detected in {{ selectedImage.processingTime }}ms
                </p>
              </div>
              <button
                @click="selectedImageId = null"
                class="p-2 text-theme-muted hover:text-theme-primary transition-colors"
              >
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- Modal Content -->
            <div class="flex-1 overflow-auto p-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <!-- Large image with boxes + landmarks -->
                <div class="relative">
                  <img
                    :src="selectedImage.dataUrl"
                    :alt="selectedImage.file.name"
                    class="w-full rounded"
                  />
                  <svg
                    class="absolute inset-0 w-full h-full pointer-events-none"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <g v-for="(face, idx) in selectedImage.results" :key="idx">
                      <rect
                        :x="face.boundingBox.x"
                        :y="face.boundingBox.y"
                        :width="face.boundingBox.width"
                        :height="face.boundingBox.height"
                        fill="none"
                        stroke="#22c55e"
                        stroke-width="0.3"
                        stroke-dasharray="1,0.5"
                      />
                      <text
                        :x="face.boundingBox.x + face.boundingBox.width / 2"
                        :y="face.boundingBox.y - 0.5"
                        fill="#22c55e"
                        font-size="2"
                        text-anchor="middle"
                      >
                        {{ idx + 1 }}
                      </text>
                      <!-- Keypoint dots -->
                      <template v-if="face.keypoints">
                        <circle
                          v-for="(kp, ki) in face.keypoints"
                          :key="'kp'+ki"
                          :cx="kp.x"
                          :cy="kp.y"
                          r="0.4"
                          :fill="keypointColor(kp.name)"
                        />
                        <!-- Eye-to-eye line -->
                        <line
                          v-if="face.keypoints.length >= 2"
                          :x1="face.keypoints[0].x"
                          :y1="face.keypoints[0].y"
                          :x2="face.keypoints[1].x"
                          :y2="face.keypoints[1].y"
                          stroke="#3b82f6"
                          stroke-width="0.15"
                          stroke-dasharray="0.5,0.3"
                          opacity="0.7"
                        />
                      </template>
                    </g>
                  </svg>
                </div>

                <!-- Cropped faces grid -->
                <div>
                  <h4 class="text-sm font-medium text-theme-primary mb-3">Detected Faces (Aligned)</h4>
                  <div class="grid grid-cols-4 gap-2 max-h-96 overflow-auto">
                    <div
                      v-for="(face, idx) in selectedImage.results"
                      :key="idx"
                      class="relative"
                    >
                      <img
                        :src="face.croppedFaceDataUrl"
                        :alt="`Face ${idx + 1}`"
                        class="w-full aspect-square object-cover rounded border border-theme"
                      />
                      <span class="absolute top-1 left-1 bg-green-500 text-white text-xs px-1 rounded">
                        {{ idx + 1 }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  </div>
</template>
