<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { db } from '../db'
import { faceService } from '../services/faceDetection'
import type { Person, FaceEmbedding } from '../types'
import { getDisplayName } from '../types'

// ============= THUMBNAIL STATE =============
const embeddingThumbnails = ref<Map<number, string>>(new Map()) // embeddingId -> blob URL

// Cosine similarity helper
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dotProduct = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB))
}

// Format bytes to human readable
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

// ============= TAB STATE =============
const activeTab = ref<'stats' | 'recognition'>('stats')

// ============= STATISTICS TAB STATE =============
const isLoading = ref(true)
const isCleaningUp = ref(false)
const persons = ref<Person[]>([])
const embeddingsByPerson = ref<Map<number, FaceEmbedding[]>>(new Map())
const expandedPersonIds = ref<Set<number>>(new Set())
const showMatrixForPerson = ref<Set<number>>(new Set()) // separate from expanded
const similarityMatrices = ref<Map<number, number[][]>>(new Map())
const deleteConfirm = ref<{ type: 'single' | 'all'; id: number } | null>(null)

// Get thumbnail URL for embedding
const getEmbeddingThumbnail = (embeddingId: number): string | undefined => {
  return embeddingThumbnails.value.get(embeddingId)
}

// ============= RECOGNITION TEST STATE =============
interface TestFace {
  id: string
  croppedFaceDataUrl: string
  boundingBox: { x: number; y: number; width: number; height: number }
  embedding?: number[]
  matches: Array<{
    person: Person
    bestSimilarity: number
    isMatch: boolean
    embeddingMatches: Array<{
      embeddingId: number
      similarity: number
      sourceTagId?: number
      createdAt: string
    }>
  }>
  processingTime: number
  status: 'pending' | 'processing' | 'done' | 'error'
  error?: string
}

const testImage = ref<{ file: File; dataUrl: string } | null>(null)
const testFaces = ref<TestFace[]>([])
const isDetecting = ref(false)
const isDragging = ref(false)

// Recognition settings
const matchThreshold = ref(0.6)
const detectionThreshold = ref(0.8)
const topNMatches = ref(5)
const iouThreshold = ref(0.25)
const distanceMetric = ref<'cosine' | 'euclidean'>('cosine')

// ============= COMPUTED STATS =============
const allEmbeddings = computed(() => {
  let all: FaceEmbedding[] = []
  embeddingsByPerson.value.forEach(embs => {
    all = all.concat(embs)
  })
  return all
})

const totalEmbeddings = computed(() => allEmbeddings.value.length)

const memoryUsageIndexedDB = computed(() => {
  const bytesPerEmbedding = 512 * 4 + 100  // ArcFace: 512 dimensions
  return formatBytes(totalEmbeddings.value * bytesPerEmbedding)
})

const memoryUsageJSON = computed(() => {
  const bytesPerEmbedding = 512 * 18  // ArcFace: 512 dimensions
  return formatBytes(totalEmbeddings.value * bytesPerEmbedding)
})

const actualEmbeddingSize = computed(() => {
  const firstEmb = allEmbeddings.value[0]
  if (!firstEmb) return null
  const jsonSize = JSON.stringify(firstEmb.embedding).length
  return {
    single: formatBytes(jsonSize),
    total: formatBytes(jsonSize * totalEmbeddings.value)
  }
})

const embeddingDimensions = computed(() => {
  const dims = new Map<number, number>()
  for (const emb of allEmbeddings.value) {
    const len = emb.embedding?.length || 0
    dims.set(len, (dims.get(len) || 0) + 1)
  }
  return Array.from(dims.entries()).map(([dim, count]) => ({ dim, count }))
})

const personsWithEmbeddings = computed(() => {
  return Array.from(embeddingsByPerson.value.entries()).filter(([_, embs]) => embs.length > 0).length
})

const avgPerPerson = computed(() => {
  if (personsWithEmbeddings.value === 0) return 0
  return (totalEmbeddings.value / personsWithEmbeddings.value).toFixed(1)
})

const sortedPersonsWithEmbeddings = computed(() => {
  const entries = Array.from(embeddingsByPerson.value.entries())
    .filter(([_, embs]) => embs.length > 0)
    .sort((a, b) => b[1].length - a[1].length)
  return entries
})

// ============= STATISTICS METHODS =============
const loadData = async () => {
  isLoading.value = true
  try {
    // Cleanup old thumbnail URLs
    embeddingThumbnails.value.forEach(url => URL.revokeObjectURL(url))
    embeddingThumbnails.value.clear()

    persons.value = await db.persons.toArray()
    const embeddings = await db.faceEmbeddings.toArray()

    const grouped = new Map<number, FaceEmbedding[]>()
    for (const emb of embeddings) {
      if (!grouped.has(emb.personId)) {
        grouped.set(emb.personId, [])
      }
      grouped.get(emb.personId)!.push(emb)

      // Load thumbnail from source tag
      if (emb.sourceTagId && emb.id) {
        const tag = await db.tags.get(emb.sourceTagId)
        if (tag?.croppedFaceBlob) {
          const url = URL.createObjectURL(tag.croppedFaceBlob)
          embeddingThumbnails.value.set(emb.id, url)
        }
      }
    }
    embeddingsByPerson.value = grouped
    similarityMatrices.value.clear()
  } finally {
    isLoading.value = false
  }
}

// Cleanup blob URLs on unmount
onUnmounted(() => {
  embeddingThumbnails.value.forEach(url => URL.revokeObjectURL(url))
})

const togglePerson = (personId: number) => {
  const expanded = expandedPersonIds.value
  if (expanded.has(personId)) {
    expanded.delete(personId)
  } else {
    expanded.add(personId)
  }
}

const toggleMatrix = (personId: number) => {
  const show = showMatrixForPerson.value
  if (show.has(personId)) {
    show.delete(personId)
  } else {
    show.add(personId)
    // Calculate matrix if not already done
    if (!similarityMatrices.value.has(personId)) {
      const embeddings = embeddingsByPerson.value.get(personId) || []
      similarityMatrices.value.set(personId, calculateSimilarityMatrix(embeddings))
    }
  }
}

const calculateSimilarityMatrix = (embeddings: FaceEmbedding[]): number[][] => {
  const n = embeddings.length
  const matrix: number[][] = []
  for (let i = 0; i < n; i++) {
    matrix[i] = []
    for (let j = 0; j < n; j++) {
      if (i === j) {
        matrix[i][j] = 1
      } else if (j < i) {
        matrix[i][j] = matrix[j][i]
      } else {
        matrix[i][j] = cosineSimilarity(embeddings[i].embedding, embeddings[j].embedding)
      }
    }
  }
  return matrix
}

const deleteEmbedding = async (id: number) => {
  await db.faceEmbeddings.delete(id)
  await loadData()
  deleteConfirm.value = null
}

const deleteAllForPerson = async (personId: number) => {
  const embeddings = embeddingsByPerson.value.get(personId) || []
  const ids = embeddings.map(e => e.id!).filter(id => id !== undefined)
  await db.faceEmbeddings.bulkDelete(ids)
  await loadData()
  deleteConfirm.value = null
}

const runCleanup = async () => {
  isCleaningUp.value = true
  try {
    await faceService.cleanupEmbeddings()
    await loadData()
  } finally {
    isCleaningUp.value = false
  }
}

const getPersonName = (personId: number): string => {
  const person = persons.value.find(p => p.id === personId)
  return person ? getDisplayName(person) : `Person #${personId}`
}

const formatDate = (dateStr: string): string => {
  try {
    return new Date(dateStr).toLocaleDateString()
  } catch {
    return dateStr
  }
}

const getSimilarityClass = (similarity: number): string => {
  if (similarity >= 0.95) return 'bg-red-500/30 text-red-300'
  if (similarity >= 0.85) return 'bg-yellow-500/20 text-yellow-300'
  if (similarity >= 0.75) return 'bg-green-500/20 text-green-300'
  return 'text-theme-muted'
}

// ============= RECOGNITION TEST METHODS =============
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
  if (files.length > 0) {
    await loadTestImage(files[0])
  }
}

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files || []).filter(f => f.type.startsWith('image/'))
  if (files.length > 0) {
    await loadTestImage(files[0])
  }
  input.value = ''
}

const loadTestImage = async (file: File) => {
  const dataUrl = await readFileAsDataUrl(file)
  testImage.value = { file, dataUrl }
  testFaces.value = []
}

const readFileAsDataUrl = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

const runRecognitionTest = async () => {
  if (!testImage.value) return

  isDetecting.value = true
  testFaces.value = []

  try {
    // Apply settings
    await faceService.setDetectionThreshold(detectionThreshold.value)
    faceService.setIouThreshold(iouThreshold.value)
    faceService.setDistanceMetric(distanceMetric.value)

    // Create image element
    const img = new Image()
    img.src = testImage.value.dataUrl
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = reject
    })

    // Detect faces
    const detectedFaces = await faceService.detectFaces(img)

    // Create test face entries
    testFaces.value = detectedFaces.map((face, idx) => ({
      id: `face-${idx}-${Date.now()}`,
      croppedFaceDataUrl: face.croppedFaceDataUrl,
      boundingBox: face.boundingBox,
      embedding: undefined,
      matches: [],
      processingTime: 0,
      status: 'pending' as const
    }))

    // Process each face sequentially for recognition
    for (const testFace of testFaces.value) {
      testFace.status = 'processing'
      const startTime = performance.now()

      try {
        // Generate embedding
        const embedding = await faceService.generateEmbedding(testFace.croppedFaceDataUrl)
        testFace.embedding = embedding

        // Find all matches
        const allMatches = await faceService.findAllMatches(embedding, topNMatches.value)

        // Mark which ones are above threshold
        testFace.matches = allMatches.map(match => ({
          ...match,
          isMatch: match.bestSimilarity >= matchThreshold.value
        }))

        testFace.processingTime = Math.round(performance.now() - startTime)
        testFace.status = 'done'
      } catch (err) {
        testFace.error = err instanceof Error ? err.message : 'Recognition failed'
        testFace.status = 'error'
      }
    }
  } catch (err) {
    console.error('Recognition test failed:', err)
  } finally {
    isDetecting.value = false
  }
}

const clearTestImage = () => {
  testImage.value = null
  testFaces.value = []
}

onMounted(loadData)
</script>

<template>
  <div class="h-screen flex flex-col bg-theme-primary overflow-hidden">
    <!-- Scrollable content -->
    <div class="flex-1 overflow-y-auto p-6">
      <div class="max-w-6xl mx-auto pb-12">
      <!-- Header -->
      <div class="mb-6 flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-serif font-semibold text-theme-primary mb-2">Embeddings Analysis</h1>
          <p class="text-theme-muted text-sm">Debug and test face embeddings</p>
        </div>
        <router-link
          to="/"
          class="px-4 py-2 bg-theme-tertiary text-theme-primary rounded-lg
                 hover:bg-theme-secondary border border-theme transition-colors"
        >
          &larr; Back to Tree
        </router-link>
      </div>

      <!-- Tabs -->
      <div class="flex gap-2 mb-6">
        <button
          @click="activeTab = 'stats'"
          :class="[
            'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
            activeTab === 'stats'
              ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]'
              : 'bg-theme-secondary text-theme-secondary hover:text-theme-primary'
          ]"
        >
          Statistics
        </button>
        <button
          @click="activeTab = 'recognition'"
          :class="[
            'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
            activeTab === 'recognition'
              ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]'
              : 'bg-theme-secondary text-theme-secondary hover:text-theme-primary'
          ]"
        >
          Recognition Test
        </button>
      </div>

      <!-- Loading state -->
      <div v-if="isLoading && activeTab === 'stats'" class="flex items-center justify-center py-20">
        <div class="w-8 h-8 border-2 border-[var(--accent-bg)] border-t-transparent rounded-full animate-spin"></div>
      </div>

      <!-- ==================== STATISTICS TAB ==================== -->
      <template v-else-if="activeTab === 'stats'">
        <!-- Overall Stats Card -->
        <div class="bg-theme-secondary border border-theme rounded-lg p-6 mb-6">
          <h2 class="text-lg font-medium text-theme-primary mb-4">Overall Statistics</h2>

          <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div class="text-center">
              <div class="text-3xl font-bold text-[var(--accent-bg)]">{{ totalEmbeddings }}</div>
              <div class="text-sm text-theme-muted">Total Embeddings</div>
            </div>
            <div class="text-center">
              <div class="text-3xl font-bold text-theme-primary">{{ personsWithEmbeddings }}</div>
              <div class="text-sm text-theme-muted">Persons</div>
            </div>
            <div class="text-center">
              <div class="text-3xl font-bold text-theme-primary">{{ avgPerPerson }}</div>
              <div class="text-sm text-theme-muted">Avg per Person</div>
            </div>
            <div class="text-center">
              <div class="text-3xl font-bold text-theme-muted">512</div>
              <div class="text-sm text-theme-muted">Dimensions (ArcFace)</div>
            </div>
          </div>

          <!-- Memory estimates -->
          <div class="bg-theme-tertiary/50 rounded-lg p-4 mb-6">
            <h3 class="text-sm font-medium text-theme-secondary mb-3">Memory Usage</h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <span class="text-theme-muted">IndexedDB (binary):</span>
                <span class="text-theme-primary ml-2 font-medium">{{ memoryUsageIndexedDB }}</span>
              </div>
              <div>
                <span class="text-theme-muted">JSON Export (est.):</span>
                <span class="text-theme-primary ml-2 font-medium">{{ memoryUsageJSON }}</span>
              </div>
              <div v-if="actualEmbeddingSize">
                <span class="text-theme-muted">JSON Export (actual):</span>
                <span class="text-[var(--accent-bg)] ml-2 font-bold">{{ actualEmbeddingSize.total }}</span>
                <span class="text-theme-muted text-xs ml-1">({{ actualEmbeddingSize.single }}/each)</span>
              </div>
            </div>
            <div v-if="embeddingDimensions.length > 0" class="mt-3 text-sm">
              <span class="text-theme-muted">Dimensions:</span>
              <span
                v-for="({ dim, count }, idx) in embeddingDimensions"
                :key="dim"
                :class="[
                  'ml-2 px-2 py-0.5 rounded',
                  dim === 512 ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                ]"
              >
                {{ dim }} ({{ count }}x){{ idx < embeddingDimensions.length - 1 ? ',' : '' }}
              </span>
            </div>
          </div>

          <div class="flex gap-3">
            <button
              @click="runCleanup"
              :disabled="isCleaningUp"
              class="px-4 py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded
                     hover:opacity-90 disabled:opacity-50 transition-colors text-sm font-medium"
            >
              {{ isCleaningUp ? 'Cleaning...' : 'Run Cleanup' }}
            </button>
            <button
              @click="loadData"
              :disabled="isLoading"
              class="px-4 py-2 bg-theme-tertiary text-theme-secondary rounded
                     hover:text-theme-primary transition-colors text-sm"
            >
              Refresh
            </button>
          </div>
        </div>

        <!-- Per-Person Breakdown -->
        <div class="bg-theme-secondary border border-theme rounded-lg overflow-hidden">
          <h2 class="text-sm font-medium text-theme-primary px-3 py-2 border-b border-theme">
            Per-Person Breakdown
          </h2>

          <div v-if="sortedPersonsWithEmbeddings.length === 0" class="p-4 text-center text-theme-muted text-sm">
            No embeddings found.
          </div>

          <div v-else class="divide-y divide-theme">
            <div
              v-for="[personId, embeddings] in sortedPersonsWithEmbeddings"
              :key="personId"
            >
              <!-- Person Header -->
              <div
                @click="togglePerson(personId)"
                class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-theme-tertiary/50 transition-colors"
              >
                <div class="flex items-center gap-2">
                  <svg
                    :class="['w-4 h-4 text-theme-muted transition-transform', expandedPersonIds.has(personId) ? 'rotate-90' : '']"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                  </svg>
                  <span class="text-sm font-medium text-theme-primary">{{ getPersonName(personId) }}</span>
                  <span class="text-xs text-theme-muted">({{ embeddings.length }})</span>
                </div>
                <button
                  @click.stop="deleteConfirm = { type: 'all', id: personId }"
                  class="px-2 py-0.5 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors"
                >
                  Delete All
                </button>
              </div>

              <!-- Expanded Content - Compact Grid -->
              <div
                v-if="expandedPersonIds.has(personId)"
                class="px-3 pb-3 bg-theme-tertiary/30"
              >
                <!-- Embeddings Grid with Thumbnails -->
                <div class="flex flex-wrap gap-2 mb-2">
                  <div
                    v-for="(emb, idx) in embeddings"
                    :key="emb.id"
                    class="relative group"
                    :title="`E${idx + 1} - ${formatDate(emb.createdAt)}${emb.sourceTagId ? ' (tag #' + emb.sourceTagId + ')' : ''}`"
                  >
                    <!-- Thumbnail or placeholder -->
                    <div class="w-12 h-14 rounded border border-theme overflow-hidden bg-theme-secondary flex items-center justify-center">
                      <img
                        v-if="getEmbeddingThumbnail(emb.id!)"
                        :src="getEmbeddingThumbnail(emb.id!)"
                        class="max-w-full max-h-full object-contain"
                        :alt="`E${idx + 1}`"
                      />
                      <div v-else class="w-full h-full flex items-center justify-center text-theme-muted text-xs">
                        ?
                      </div>
                    </div>
                    <!-- Label -->
                    <div class="text-center text-xs text-theme-muted mt-0.5">E{{ idx + 1 }}</div>
                    <!-- Delete button on hover -->
                    <button
                      @click="deleteConfirm = { type: 'single', id: emb.id! }"
                      class="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full text-xs opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                    >
                      &times;
                    </button>
                  </div>
                </div>

                <!-- Collapsible Similarity Matrix -->
                <div v-if="embeddings.length > 1">
                  <button
                    @click.stop="toggleMatrix(personId)"
                    class="text-xs text-theme-muted hover:text-theme-secondary transition-colors"
                  >
                    {{ showMatrixForPerson.has(personId) ? '▼ Hide' : '▶ Show' }} similarity matrix
                  </button>

                  <div v-if="showMatrixForPerson.has(personId)" class="mt-2 overflow-x-auto">
                    <table class="text-xs font-mono">
                      <thead>
                        <tr>
                          <th class="px-1.5 py-0.5 text-theme-muted"></th>
                          <th
                            v-for="(_, i) in embeddings"
                            :key="i"
                            class="px-1.5 py-0.5 text-theme-muted text-center"
                          >
                            E{{ i + 1 }}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(row, i) in similarityMatrices.get(personId)" :key="i">
                          <td class="px-1.5 py-0.5 text-theme-muted">E{{ i + 1 }}</td>
                          <td
                            v-for="(sim, j) in row"
                            :key="j"
                            :class="[
                              'px-1.5 py-0.5 text-center',
                              i === j ? 'text-theme-muted' : getSimilarityClass(sim)
                            ]"
                          >
                            {{ sim.toFixed(2) }}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <p class="text-xs text-theme-muted mt-1">
                      <span class="text-red-400">Red</span> &gt;95%,
                      <span class="text-yellow-400">Yellow</span> 85-95%,
                      <span class="text-green-400">Green</span> 75-85%
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- ==================== RECOGNITION TEST TAB ==================== -->
      <template v-else-if="activeTab === 'recognition'">
        <!-- Settings -->
        <div class="bg-theme-secondary border border-theme rounded-lg p-4 mb-4">
          <h2 class="text-sm font-medium text-theme-primary mb-3">Recognition Settings</h2>

          <div class="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
            <!-- Match Threshold -->
            <div>
              <div class="flex justify-between items-center mb-1">
                <label class="text-xs text-theme-secondary">Match Threshold</label>
                <span class="text-xs font-mono text-[var(--accent-bg)]">{{ matchThreshold.toFixed(2) }}</span>
              </div>
              <input
                type="range"
                min="0.3"
                max="0.9"
                step="0.05"
                v-model.number="matchThreshold"
                class="w-full accent-[var(--accent-bg)] h-1"
              />
            </div>

            <!-- Detection Threshold -->
            <div>
              <div class="flex justify-between items-center mb-1">
                <label class="text-xs text-theme-secondary">Detection Confidence</label>
                <span class="text-xs font-mono text-[var(--accent-bg)]">{{ detectionThreshold.toFixed(2) }}</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.99"
                step="0.05"
                v-model.number="detectionThreshold"
                class="w-full accent-[var(--accent-bg)] h-1"
              />
            </div>

            <!-- Top N Matches -->
            <div>
              <div class="flex justify-between items-center mb-1">
                <label class="text-xs text-theme-secondary">Show Top N</label>
                <span class="text-xs font-mono text-[var(--accent-bg)]">{{ topNMatches }}</span>
              </div>
              <input
                type="range"
                min="3"
                max="10"
                step="1"
                v-model.number="topNMatches"
                class="w-full accent-[var(--accent-bg)] h-1"
              />
            </div>

            <!-- Distance Metric -->
            <div>
              <div class="flex justify-between items-center mb-1">
                <label class="text-xs text-theme-secondary">Distance Metric</label>
              </div>
              <select
                v-model="distanceMetric"
                class="w-full bg-theme-tertiary text-theme-primary text-xs rounded px-2 py-1.5 border border-theme focus:outline-none focus:border-[var(--accent-bg)]"
              >
                <option value="cosine">Cosine Similarity</option>
                <option value="euclidean">Euclidean Distance</option>
              </select>
            </div>
          </div>

          <!-- Model Info Footer -->
          <div class="text-xs text-theme-muted border-t border-theme pt-2">
            Model: <span class="text-theme-secondary">ArcFace</span> (512-dim) •
            Detection: <span class="text-theme-secondary">MediaPipe BlazeFace</span>
          </div>
        </div>

        <!-- Image Upload - Compact -->
        <div class="bg-theme-secondary border border-theme rounded-lg p-4 mb-4">
          <div v-if="!testImage">
            <div
              @dragover="handleDragOver"
              @dragleave="handleDragLeave"
              @drop="handleDrop"
              :class="[
                'border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer',
                isDragging
                  ? 'border-[var(--accent-bg)] bg-[var(--accent-bg)]/10'
                  : 'border-theme hover:border-theme-strong'
              ]"
            >
              <input
                type="file"
                accept="image/*"
                @change="handleFileSelect"
                class="hidden"
                id="recognition-file-input"
              />
              <label for="recognition-file-input" class="cursor-pointer">
                <p class="text-theme-secondary text-sm">Drop image or click to select</p>
              </label>
            </div>
          </div>

          <div v-else>
            <div class="flex gap-4 items-start">
              <!-- Image preview -->
              <div class="relative flex-shrink-0">
                <img
                  :src="testImage.dataUrl"
                  :alt="testImage.file.name"
                  class="max-h-[200px] w-auto rounded border border-theme"
                />
                <svg
                  v-if="testFaces.length > 0"
                  class="absolute top-0 left-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <g v-for="face in testFaces" :key="face.id">
                    <rect
                      :x="face.boundingBox.x"
                      :y="face.boundingBox.y"
                      :width="face.boundingBox.width"
                      :height="face.boundingBox.height"
                      fill="none"
                      :stroke="face.matches[0]?.isMatch ? '#22c55e' : '#ef4444'"
                      stroke-width="0.5"
                    />
                  </g>
                </svg>
              </div>

              <!-- Controls -->
              <div class="flex flex-col gap-2">
                <button
                  @click="runRecognitionTest"
                  :disabled="isDetecting"
                  class="px-3 py-1.5 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded
                         hover:opacity-90 disabled:opacity-50 transition-colors text-sm font-medium"
                >
                  {{ isDetecting ? 'Processing...' : 'Run' }}
                </button>
                <button
                  @click="clearTestImage"
                  :disabled="isDetecting"
                  class="px-3 py-1.5 bg-theme-tertiary text-theme-secondary rounded
                         hover:text-theme-primary disabled:opacity-50 transition-colors text-xs"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Results - Compact -->
        <div v-if="testFaces.length > 0" class="bg-theme-secondary border border-theme rounded-lg overflow-hidden">
          <h2 class="text-sm font-medium text-theme-primary px-3 py-2 border-b border-theme">
            Detected Faces ({{ testFaces.length }})
          </h2>

          <div class="divide-y divide-theme">
            <div
              v-for="(face, idx) in testFaces"
              :key="face.id"
              class="p-3"
            >
              <div class="flex gap-3">
                <!-- Face crop -->
                <div class="flex-shrink-0">
                  <img
                    :src="face.croppedFaceDataUrl"
                    :alt="`Face ${idx + 1}`"
                    class="w-16 h-16 object-cover rounded border border-theme"
                  />
                  <div class="text-center text-xs text-theme-muted">#{{ idx + 1 }}</div>
                </div>

                <!-- Matches -->
                <div class="flex-1 min-w-0">
                  <div v-if="face.status === 'pending'" class="text-theme-muted text-xs">Waiting...</div>
                  <div v-else-if="face.status === 'processing'" class="flex items-center gap-1 text-theme-muted text-xs">
                    <div class="w-3 h-3 border-2 border-[var(--accent-bg)] border-t-transparent rounded-full animate-spin"></div>
                    Processing...
                  </div>
                  <div v-else-if="face.status === 'error'" class="text-red-400 text-xs">{{ face.error }}</div>
                  <div v-else-if="face.status === 'done'">
                    <!-- Match header -->
                    <div class="flex items-center gap-2 mb-2">
                      <span
                        :class="[
                          'px-1.5 py-0.5 text-xs rounded font-medium',
                          face.matches[0]?.isMatch ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                        ]"
                      >
                        {{ face.matches[0]?.isMatch ? 'MATCH' : 'NO MATCH' }}
                      </span>
                      <span class="text-xs text-theme-muted">{{ face.processingTime }}ms</span>
                    </div>

                    <!-- Match list with thumbnails -->
                    <div v-if="face.matches.length > 0" class="space-y-1">
                      <div
                        v-for="(match, mIdx) in face.matches"
                        :key="match.person.id"
                        class="flex items-center gap-2"
                      >
                        <!-- Best matching embedding thumbnail -->
                        <div class="w-6 h-8 rounded overflow-hidden bg-theme-tertiary flex-shrink-0 flex items-center justify-center">
                          <img
                            v-if="match.embeddingMatches[0] && getEmbeddingThumbnail(match.embeddingMatches[0].embeddingId)"
                            :src="getEmbeddingThumbnail(match.embeddingMatches[0].embeddingId)"
                            class="max-w-full max-h-full object-contain"
                          />
                          <div v-else class="w-full h-full flex items-center justify-center text-theme-muted text-xs">?</div>
                        </div>
                        <span class="text-xs text-theme-muted w-3">{{ mIdx + 1 }}.</span>
                        <span class="text-xs text-theme-primary truncate flex-1">{{ getDisplayName(match.person) }}</span>
                        <span
                          class="text-xs font-mono w-10 text-right"
                          :class="match.isMatch ? 'text-green-400' : 'text-theme-muted'"
                        >
                          {{ (match.bestSimilarity * 100).toFixed(0) }}%
                        </span>
                        <div class="w-16 h-1.5 bg-theme-tertiary rounded overflow-hidden">
                          <div
                            :class="['h-full', match.isMatch ? 'bg-green-500' : 'bg-gray-500']"
                            :style="{ width: `${match.bestSimilarity * 100}%` }"
                          ></div>
                        </div>
                        <span class="text-xs w-4" :class="match.isMatch ? 'text-green-400' : 'text-theme-muted'">
                          {{ match.isMatch ? '✓' : '✗' }}
                        </span>
                      </div>
                    </div>
                    <div v-else class="text-xs text-theme-muted">No embeddings to compare.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="!testImage" class="text-center py-8 text-theme-muted text-sm">
          Upload an image to test recognition.
        </div>
      </template>

      <!-- Delete Confirmation Modal -->
      <Teleport to="body">
        <div
          v-if="deleteConfirm"
          class="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          @click.self="deleteConfirm = null"
        >
          <div class="bg-theme-secondary border border-theme rounded-lg p-6 max-w-md w-full">
            <h3 class="text-lg font-medium text-theme-primary mb-4">Confirm Delete</h3>
            <p class="text-theme-secondary mb-6">
              <template v-if="deleteConfirm.type === 'single'">
                Are you sure you want to delete this embedding?
              </template>
              <template v-else>
                Are you sure you want to delete all embeddings for <strong>{{ getPersonName(deleteConfirm.id) }}</strong>?
              </template>
            </p>
            <div class="flex gap-3 justify-end">
              <button
                @click="deleteConfirm = null"
                class="px-4 py-2 bg-theme-tertiary text-theme-secondary rounded hover:text-theme-primary transition-colors"
              >
                Cancel
              </button>
              <button
                @click="deleteConfirm.type === 'single' ? deleteEmbedding(deleteConfirm.id) : deleteAllForPerson(deleteConfirm.id)"
                class="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-500 transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </Teleport>
      </div>
    </div>
  </div>
</template>
