import * as ort from 'onnxruntime-web'
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision'
import { db } from '../db'
import type { Person, FaceEmbedding } from '../types'

// Types for face detection results
export interface FaceDetectionResult {
  boundingBox: {
    x: number      // percentage (0-100)
    y: number      // percentage (0-100)
    width: number  // percentage (0-100)
    height: number // percentage (0-100)
  }
  croppedFaceDataUrl: string
  embedding?: number[]
  suggestedPerson?: Person
  confidence?: number
  keypoints?: Array<{ x: number; y: number; name?: string }>  // percentage coords for debug
}

// ArcFace model constants
const ARCFACE_SIZE = 112
const ARCFACE_MEAN = 127.5
const ARCFACE_STD = 128.0
const EMBEDDING_DIM = 512

// ArcFace target eye positions for 112x112 aligned face
// Standard positions used in InsightFace/ArcFace training
const LEFT_EYE_TARGET = { x: 38.2946, y: 51.6963 }   // subject's left eye
const RIGHT_EYE_TARGET = { x: 73.5318, y: 51.5014 }   // subject's right eye
const TARGET_EYE_DISTANCE = RIGHT_EYE_TARGET.x - LEFT_EYE_TARGET.x  // ~35.24

// Singleton state
let faceDetector: FaceDetector | null = null
let arcfaceSession: ort.InferenceSession | null = null
let initPromise: Promise<void> | null = null
let currentDetectionThreshold = 0.8
let currentDistanceMetric: 'cosine' | 'euclidean' = 'cosine'

// Similarity calculation (supports cosine and euclidean)
function calculateSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0

  if (currentDistanceMetric === 'euclidean') {
    let sumSquaredDiff = 0
    for (let i = 0; i < a.length; i++) {
      const diff = a[i] - b[i]
      sumSquaredDiff += diff * diff
    }
    const distance = Math.sqrt(sumSquaredDiff)
    return Math.max(0, 1 - distance / 2)
  } else {
    let dotProduct = 0
    let normA = 0
    let normB = 0

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i]
      normA += a[i] * a[i]
      normB += b[i] * b[i]
    }

    const magnitude = Math.sqrt(normA) * Math.sqrt(normB)
    return magnitude === 0 ? 0 : dotProduct / magnitude
  }
}

// Alias for backward compatibility
const cosineSimilarity = calculateSimilarity

// Align face for ArcFace using eye keypoints (similarity transform)
function alignFaceForArcFace(
  image: HTMLImageElement | HTMLCanvasElement,
  leftEye: { x: number; y: number },   // pixel coords, subject's left eye
  rightEye: { x: number; y: number }    // pixel coords, subject's right eye
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = ARCFACE_SIZE
  canvas.height = ARCFACE_SIZE
  const ctx = canvas.getContext('2d')!

  // Calculate angle between eyes
  const dx = rightEye.x - leftEye.x
  const dy = rightEye.y - leftEye.y
  const angle = Math.atan2(dy, dx)

  // Calculate scale
  const detectedEyeDistance = Math.sqrt(dx * dx + dy * dy)
  const scale = TARGET_EYE_DISTANCE / detectedEyeDistance

  // Calculate center of detected eyes
  const eyeCenterX = (leftEye.x + rightEye.x) / 2
  const eyeCenterY = (leftEye.y + rightEye.y) / 2

  // Target center of eyes in output
  const targetCenterX = (LEFT_EYE_TARGET.x + RIGHT_EYE_TARGET.x) / 2
  const targetCenterY = (LEFT_EYE_TARGET.y + RIGHT_EYE_TARGET.y) / 2

  // Apply similarity transform: translate to target center, scale, rotate around eye center
  ctx.translate(targetCenterX, targetCenterY)
  ctx.scale(scale, scale)
  ctx.rotate(-angle)
  ctx.translate(-eyeCenterX, -eyeCenterY)

  ctx.drawImage(image, 0, 0)

  return canvas
}

// Fallback: crop face without alignment (when keypoints unavailable)
function cropFaceUnaligned(
  image: HTMLImageElement | HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number },
  imageWidth: number,
  imageHeight: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')

  // Convert percentage to pixels
  const pixelX = (box.x / 100) * imageWidth
  const pixelY = (box.y / 100) * imageHeight
  const pixelWidth = (box.width / 100) * imageWidth
  const pixelHeight = (box.height / 100) * imageHeight

  // Add padding around face (20%)
  const padding = 0.2
  const paddedX = Math.max(0, pixelX - pixelWidth * padding)
  const paddedY = Math.max(0, pixelY - pixelHeight * padding)
  const paddedWidth = Math.min(imageWidth - paddedX, pixelWidth * (1 + 2 * padding))
  const paddedHeight = Math.min(imageHeight - paddedY, pixelHeight * (1 + 2 * padding))

  canvas.width = ARCFACE_SIZE
  canvas.height = ARCFACE_SIZE

  const ctx = canvas.getContext('2d')!
  ctx.drawImage(
    image,
    paddedX, paddedY, paddedWidth, paddedHeight,
    0, 0, ARCFACE_SIZE, ARCFACE_SIZE
  )

  return canvas
}

// IoU between two percentage-based boxes
function boxIou(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)

  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const aArea = a.width * a.height
  const bArea = b.width * b.height
  const union = aArea + bArea - intersection

  return union > 0 ? intersection / union : 0
}

// NMS for merged tile results (percentage-based boxes)
function nmsResults(results: FaceDetectionResult[], iouThreshold: number = 0.3): FaceDetectionResult[] {
  if (results.length <= 1) return results

  // Sort by box area (larger first - prefer larger detections)
  const sorted = [...results].sort((a, b) => {
    const aArea = a.boundingBox.width * a.boundingBox.height
    const bArea = b.boundingBox.width * b.boundingBox.height
    return bArea - aArea
  })

  const kept: FaceDetectionResult[] = []
  const suppressed = new Set<number>()

  for (let i = 0; i < sorted.length; i++) {
    if (suppressed.has(i)) continue
    kept.push(sorted[i])

    for (let j = i + 1; j < sorted.length; j++) {
      if (suppressed.has(j)) continue
      if (boxIou(sorted[i].boundingBox, sorted[j].boundingBox) > iouThreshold) {
        suppressed.add(j)
      }
    }
  }

  return kept
}

// Process a single MediaPipe detection into a FaceDetectionResult
// tileOffset: pixel offset of tile in original image (0,0 for full-image detection)
// tileSize: pixel size of tile (used to convert normalized keypoints to pixels)
// imageSize: original image size (used for percentage conversion and alignment)
const KEYPOINT_NAMES = ['leftEye', 'rightEye', 'noseTip', 'mouth', 'leftEar', 'rightEar']

function processDetection(
  detection: any,
  image: HTMLImageElement | HTMLCanvasElement,
  tileOffsetX: number,
  tileOffsetY: number,
  tileWidth: number,
  tileHeight: number,
  imageWidth: number,
  imageHeight: number
): FaceDetectionResult | null {
  const bbox = detection.boundingBox
  if (!bbox) return null

  // Convert bbox from tile pixels to full-image percentage
  const boundingBox = {
    x: ((tileOffsetX + bbox.originX) / imageWidth) * 100,
    y: ((tileOffsetY + bbox.originY) / imageHeight) * 100,
    width: (bbox.width / imageWidth) * 100,
    height: (bbox.height / imageHeight) * 100
  }

  if (boundingBox.width < 1 || boundingBox.height < 1) return null

  const mpKeypoints = detection.keypoints
  let croppedCanvas: HTMLCanvasElement
  const keypointsPercent: Array<{ x: number; y: number; name?: string }> = []

  if (mpKeypoints && mpKeypoints.length >= 2) {
    // Convert keypoints from tile-normalized to full-image coordinates
    for (let i = 0; i < mpKeypoints.length; i++) {
      keypointsPercent.push({
        x: ((tileOffsetX + mpKeypoints[i].x * tileWidth) / imageWidth) * 100,
        y: ((tileOffsetY + mpKeypoints[i].y * tileHeight) / imageHeight) * 100,
        name: KEYPOINT_NAMES[i] || `kp${i}`
      })
    }

    // Eye positions in original image pixel coordinates
    const leftEyePixel = {
      x: tileOffsetX + mpKeypoints[0].x * tileWidth,
      y: tileOffsetY + mpKeypoints[0].y * tileHeight
    }
    const rightEyePixel = {
      x: tileOffsetX + mpKeypoints[1].x * tileWidth,
      y: tileOffsetY + mpKeypoints[1].y * tileHeight
    }

    const eyeDx = rightEyePixel.x - leftEyePixel.x
    const eyeDy = rightEyePixel.y - leftEyePixel.y
    const eyeDistance = Math.sqrt(eyeDx * eyeDx + eyeDy * eyeDy)

    if (eyeDistance >= 5) {
      croppedCanvas = alignFaceForArcFace(image, leftEyePixel, rightEyePixel)
    } else {
      croppedCanvas = cropFaceUnaligned(image, boundingBox, imageWidth, imageHeight)
    }
  } else {
    croppedCanvas = cropFaceUnaligned(image, boundingBox, imageWidth, imageHeight)
  }

  return {
    boundingBox,
    croppedFaceDataUrl: croppedCanvas.toDataURL('image/jpeg', 0.9),
    keypoints: keypointsPercent.length > 0 ? keypointsPercent : undefined
  }
}

export const faceService = {
  isInitialized: false,
  isLoading: false,
  loadingProgress: '',

  // Initialize models (lazy loading)
  async initialize(): Promise<void> {
    if (this.isInitialized) return
    if (initPromise) return initPromise

    this.isLoading = true

    initPromise = (async () => {
      try {
        // Initialize MediaPipe Face Detector
        this.loadingProgress = 'Loading face detection model...'

        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm'
        )

        faceDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
            delegate: 'GPU'
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: currentDetectionThreshold
        })
        console.log('MediaPipe BlazeFace model loaded successfully')

        // Initialize ArcFace for face embeddings (still using ONNX Runtime WASM)
        this.loadingProgress = 'Loading face recognition model (ArcFace)...'
        ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.0/dist/'

        const arcfaceUrl = 'https://huggingface.co/onnx-community/arcface-onnx/resolve/main/arcface.onnx'
        arcfaceSession = await ort.InferenceSession.create(arcfaceUrl, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all'
        })
        console.log('ArcFace model loaded successfully')

        this.isInitialized = true
        this.loadingProgress = ''
        console.log('Face detection models loaded successfully')
      } catch (error) {
        console.error('Failed to initialize face detection:', error)
        throw error
      } finally {
        this.isLoading = false
      }
    })()

    return initPromise
  },

  // Update detection threshold
  async setDetectionThreshold(threshold: number): Promise<void> {
    currentDetectionThreshold = threshold
    // Update MediaPipe detector if already initialized
    if (faceDetector) {
      faceDetector.setOptions({ minDetectionConfidence: threshold })
    }
  },

  // Get current detection threshold
  getDetectionThreshold(): number {
    return currentDetectionThreshold
  },

  // No-op: MediaPipe handles NMS internally
  setIouThreshold(_threshold: number): void {
    // MediaPipe performs NMS internally, no external control needed
  },

  // Get IoU threshold (kept for API compat, returns fixed value)
  getIouThreshold(): number {
    return 0.3  // MediaPipe internal default
  },

  // Set distance metric
  setDistanceMetric(metric: 'cosine' | 'euclidean'): void {
    currentDistanceMetric = metric
  },

  // Get current distance metric
  getDistanceMetric(): 'cosine' | 'euclidean' {
    return currentDistanceMetric
  },

  // Get model info
  getModelInfo(): { detection: string; recognition: string; embeddingDim: number } {
    return {
      detection: 'MediaPipe BlazeFace',
      recognition: 'ArcFace',
      embeddingDim: EMBEDDING_DIM
    }
  },

  // Detect faces in an image
  async detectFaces(image: HTMLImageElement, threshold?: number): Promise<FaceDetectionResult[]> {
    if (!faceDetector) {
      await this.initialize()
    }

    // Update threshold if provided
    if (threshold !== undefined && threshold !== currentDetectionThreshold) {
      currentDetectionThreshold = threshold
      faceDetector!.setOptions({ minDetectionConfidence: threshold })
    }

    const imageWidth = image.naturalWidth
    const imageHeight = image.naturalHeight

    // --- PASS 1: Try full-image detection (with downscale if needed for WebGL) ---
    const MAX_DETECT_DIM = 4096
    let detectInput: HTMLImageElement | HTMLCanvasElement = image
    let detectWidth = imageWidth
    let detectHeight = imageHeight

    if (imageWidth > MAX_DETECT_DIM || imageHeight > MAX_DETECT_DIM) {
      const scale = Math.min(MAX_DETECT_DIM / imageWidth, MAX_DETECT_DIM / imageHeight)
      detectWidth = Math.round(imageWidth * scale)
      detectHeight = Math.round(imageHeight * scale)
      const resizeCanvas = document.createElement('canvas')
      resizeCanvas.width = detectWidth
      resizeCanvas.height = detectHeight
      const resizeCtx = resizeCanvas.getContext('2d')!
      resizeCtx.drawImage(image, 0, 0, detectWidth, detectHeight)
      detectInput = resizeCanvas
      console.log(`[FaceDetection] Resized ${imageWidth}x${imageHeight} -> ${detectWidth}x${detectHeight} for full-image pass`)
    }

    console.log(`[FaceDetection] Pass 1: full-image detect on ${detectWidth}x${detectHeight}, threshold=${currentDetectionThreshold}`)
    let results: FaceDetectionResult[] = []

    try {
      const mpResults = faceDetector!.detect(detectInput)
      console.log(`[FaceDetection] Pass 1: ${mpResults.detections.length} detections`)

      for (const detection of mpResults.detections) {
        const result = processDetection(
          detection, image,
          0, 0,                    // no tile offset
          detectWidth, detectHeight, // tile = full resized image
          imageWidth, imageHeight    // original dims
        )
        if (result) results.push(result)
      }
    } catch (e) {
      console.error('[FaceDetection] Pass 1 detect() threw:', e)
    }

    // --- PASS 2: Tile-based detection for large images (catches small faces) ---
    // Only if image is large enough that faces could be too small for full-image pass
    const MIN_DIM_FOR_TILING = 1600
    if (imageWidth > MIN_DIM_FOR_TILING || imageHeight > MIN_DIM_FOR_TILING) {
      const TARGET_TILE = 1200  // each tile ~1200px → faces large relative to tile
      const OVERLAP = 0.25     // 25% overlap between tiles

      const cols = Math.max(2, Math.ceil(imageWidth / TARGET_TILE))
      const rows = Math.max(2, Math.ceil(imageHeight / TARGET_TILE))
      const tileW = Math.ceil(imageWidth / cols * (1 + OVERLAP))
      const tileH = Math.ceil(imageHeight / rows * (1 + OVERLAP))
      const stepX = Math.floor(imageWidth / cols)
      const stepY = Math.floor(imageHeight / rows)

      console.log(`[FaceDetection] Pass 2: tiling ${cols}x${rows}, tile=${tileW}x${tileH}, step=${stepX}x${stepY}`)
      let tileDetections = 0

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const tileX = Math.max(0, Math.min(col * stepX, imageWidth - tileW))
          const tileY = Math.max(0, Math.min(row * stepY, imageHeight - tileH))
          const actualTileW = Math.min(tileW, imageWidth - tileX)
          const actualTileH = Math.min(tileH, imageHeight - tileY)

          // Create tile canvas (cap at MAX_DETECT_DIM for WebGL)
          let canvasW = actualTileW
          let canvasH = actualTileH
          if (canvasW > MAX_DETECT_DIM || canvasH > MAX_DETECT_DIM) {
            const s = Math.min(MAX_DETECT_DIM / canvasW, MAX_DETECT_DIM / canvasH)
            canvasW = Math.round(canvasW * s)
            canvasH = Math.round(canvasH * s)
          }

          const tileCanvas = document.createElement('canvas')
          tileCanvas.width = canvasW
          tileCanvas.height = canvasH
          const tileCtx = tileCanvas.getContext('2d')!
          tileCtx.drawImage(image, tileX, tileY, actualTileW, actualTileH, 0, 0, canvasW, canvasH)

          try {
            const tileResults = faceDetector!.detect(tileCanvas)

            for (const detection of tileResults.detections) {
              const result = processDetection(
                detection, image,
                tileX, tileY,             // tile offset in original image
                actualTileW, actualTileH,  // tile covers this area of original image
                imageWidth, imageHeight     // original image dims
              )
              if (result) {
                results.push(result)
                tileDetections++
              }
            }
          } catch (e) {
            // Individual tile failure is OK, continue with other tiles
          }
        }
      }

      console.log(`[FaceDetection] Pass 2: ${tileDetections} tile detections`)

      // NMS to remove duplicates from overlapping tiles + full-image pass
      if (results.length > 1) {
        const before = results.length
        results = nmsResults(results, 0.3)
        console.log(`[FaceDetection] NMS: ${before} -> ${results.length} faces`)
      }
    }

    console.log(`[FaceDetection] Returning ${results.length} faces`)
    return results
  },

  // Generate embedding for a face image using ArcFace
  async generateEmbedding(faceImage: HTMLCanvasElement | string): Promise<number[]> {
    if (!arcfaceSession) {
      await this.initialize()
    }

    // Convert input to canvas if it's a data URL
    let canvas: HTMLCanvasElement
    if (typeof faceImage === 'string') {
      canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      const img = new Image()
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = reject
        img.src = faceImage
      })
      canvas.width = ARCFACE_SIZE
      canvas.height = ARCFACE_SIZE
      ctx.drawImage(img, 0, 0, ARCFACE_SIZE, ARCFACE_SIZE)
    } else {
      // Resize canvas to ArcFace input size
      canvas = document.createElement('canvas')
      canvas.width = ARCFACE_SIZE
      canvas.height = ARCFACE_SIZE
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(faceImage, 0, 0, ARCFACE_SIZE, ARCFACE_SIZE)
    }

    // Get image data and preprocess for ArcFace
    const ctx = canvas.getContext('2d')!
    const imageData = ctx.getImageData(0, 0, ARCFACE_SIZE, ARCFACE_SIZE)
    const data = imageData.data

    // ArcFace expects NHWC format: (1, 112, 112, 3)
    // Normalize: (pixel - 127.5) / 128.0
    const tensor = new Float32Array(ARCFACE_SIZE * ARCFACE_SIZE * 3)
    for (let i = 0; i < ARCFACE_SIZE * ARCFACE_SIZE; i++) {
      const pixelIdx = i * 4
      const tensorIdx = i * 3
      tensor[tensorIdx] = (data[pixelIdx] - ARCFACE_MEAN) / ARCFACE_STD       // R
      tensor[tensorIdx + 1] = (data[pixelIdx + 1] - ARCFACE_MEAN) / ARCFACE_STD // G
      tensor[tensorIdx + 2] = (data[pixelIdx + 2] - ARCFACE_MEAN) / ARCFACE_STD // B
    }

    // Run ArcFace inference
    const inputTensor = new ort.Tensor('float32', tensor, [1, ARCFACE_SIZE, ARCFACE_SIZE, 3])
    const feeds: Record<string, ort.Tensor> = {}
    const inputName = arcfaceSession!.inputNames[0]
    feeds[inputName] = inputTensor

    const arcResults = await arcfaceSession!.run(feeds)
    const outputName = arcfaceSession!.outputNames[0]
    const embedding = Array.from(arcResults[outputName].data as Float32Array)

    // L2 normalize the embedding
    const norm = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0))
    if (norm > 0) {
      return embedding.map(val => val / norm)
    }

    return embedding
  },

  // Find best matching person for an embedding
  // Threshold lowered from 0.6 to 0.4 to handle mixed aligned/unaligned embeddings during transition
  async findMatch(
    embedding: number[],
    threshold: number = 0.4
  ): Promise<{ person: Person; confidence: number } | null> {
    const allEmbeddings = await db.faceEmbeddings.toArray()

    console.log(`[FaceMatch] Comparing against ${allEmbeddings.length} stored embeddings (input dim=${embedding.length})`)
    if (allEmbeddings.length === 0) return null

    // Log dimension info for debugging
    const dims = new Set(allEmbeddings.map(e => e.embedding?.length))
    console.log(`[FaceMatch] Stored embedding dimensions: ${[...dims].join(', ')}`)

    const personScores = new Map<number, number>()

    for (const storedEmb of allEmbeddings) {
      const similarity = cosineSimilarity(embedding, storedEmb.embedding)
      const currentBest = personScores.get(storedEmb.personId) || 0
      if (similarity > currentBest) {
        personScores.set(storedEmb.personId, similarity)
      }
    }

    let bestPersonId: number | null = null
    let bestScore = 0

    for (const [personId, score] of personScores) {
      if (score > bestScore && score >= threshold) {
        bestScore = score
        bestPersonId = personId
      }
    }

    // Log top 3 matches for debugging
    const sortedScores = [...personScores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    console.log(`[FaceMatch] Top matches: ${sortedScores.map(([pid, s]) => `person#${pid}=${s.toFixed(3)}`).join(', ')} (threshold=${threshold})`)

    if (bestPersonId === null) return null

    const person = await db.persons.get(bestPersonId)
    if (!person) return null

    console.log(`[FaceMatch] Best match: ${person.firstName} ${person.lastName} (score=${bestScore.toFixed(3)})`)
    return { person, confidence: bestScore }
  },

  // Find all matching persons for an embedding (for debugging/analysis)
  async findAllMatches(
    embedding: number[],
    topN: number = 5
  ): Promise<Array<{
    person: Person;
    bestSimilarity: number;
    embeddingMatches: Array<{
      embeddingId: number;
      similarity: number;
      sourceTagId?: number;
      createdAt: string;
    }>;
  }>> {
    const allEmbeddings = await db.faceEmbeddings.toArray()

    if (allEmbeddings.length === 0) return []

    // Calculate similarity for each stored embedding
    const embeddingScores: Array<{
      personId: number;
      embeddingId: number;
      similarity: number;
      sourceTagId?: number;
      createdAt: string;
    }> = []

    for (const storedEmb of allEmbeddings) {
      const similarity = cosineSimilarity(embedding, storedEmb.embedding)
      embeddingScores.push({
        personId: storedEmb.personId,
        embeddingId: storedEmb.id!,
        similarity,
        sourceTagId: storedEmb.sourceTagId,
        createdAt: storedEmb.createdAt
      })
    }

    // Group by person and find best similarity for each
    const personMap = new Map<number, {
      bestSimilarity: number;
      embeddingMatches: Array<{
        embeddingId: number;
        similarity: number;
        sourceTagId?: number;
        createdAt: string;
      }>;
    }>()

    for (const score of embeddingScores) {
      if (!personMap.has(score.personId)) {
        personMap.set(score.personId, {
          bestSimilarity: 0,
          embeddingMatches: []
        })
      }
      const personData = personMap.get(score.personId)!
      personData.embeddingMatches.push({
        embeddingId: score.embeddingId,
        similarity: score.similarity,
        sourceTagId: score.sourceTagId,
        createdAt: score.createdAt
      })
      if (score.similarity > personData.bestSimilarity) {
        personData.bestSimilarity = score.similarity
      }
    }

    // Sort each person's embeddings by similarity (descending)
    for (const data of personMap.values()) {
      data.embeddingMatches.sort((a, b) => b.similarity - a.similarity)
    }

    // Convert to array and sort by best similarity
    const sortedResults: Array<{
      personId: number;
      bestSimilarity: number;
      embeddingMatches: Array<{
        embeddingId: number;
        similarity: number;
        sourceTagId?: number;
        createdAt: string;
      }>;
    }> = []

    for (const [personId, data] of personMap) {
      sortedResults.push({ personId, ...data })
    }

    sortedResults.sort((a, b) => b.bestSimilarity - a.bestSimilarity)

    // Get top N and resolve person objects
    const topResults = sortedResults.slice(0, topN)
    const finalResults: Array<{
      person: Person;
      bestSimilarity: number;
      embeddingMatches: Array<{
        embeddingId: number;
        similarity: number;
        sourceTagId?: number;
        createdAt: string;
      }>;
    }> = []

    for (const result of topResults) {
      const person = await db.persons.get(result.personId)
      if (person) {
        finalResults.push({
          person,
          bestSimilarity: result.bestSimilarity,
          embeddingMatches: result.embeddingMatches
        })
      }
    }

    return finalResults
  },

  // Detect faces and match with known persons
  async detectAndMatch(image: HTMLImageElement): Promise<FaceDetectionResult[]> {
    const faces = await this.detectFaces(image)

    for (const face of faces) {
      try {
        const embedding = await this.generateEmbedding(face.croppedFaceDataUrl)
        face.embedding = embedding

        const match = await this.findMatch(embedding)
        if (match) {
          face.suggestedPerson = match.person
          face.confidence = match.confidence
        }
      } catch (error) {
        console.error('Error processing face:', error)
      }
    }

    return faces
  },

  // Save embedding for a person (with deduplication)
  async saveEmbedding(
    personId: number,
    embedding: number[],
    sourceTagId?: number
  ): Promise<number | null> {
    const MAX_EMBEDDINGS_PER_PERSON = 10
    const SIMILARITY_THRESHOLD = 0.95

    const cleanEmbedding = Array.isArray(embedding)
      ? embedding.map(v => Number(v))
      : Array.from(embedding as any).map(v => Number(v))

    // Get existing embeddings for this person
    const existingEmbeddings = await db.faceEmbeddings
      .where('personId')
      .equals(personId)
      .toArray()

    // Check 1: If sourceTagId already has an embedding, skip
    if (sourceTagId) {
      const existsForTag = existingEmbeddings.some(e => e.sourceTagId === sourceTagId)
      if (existsForTag) {
        console.log(`Embedding already exists for tag ${sourceTagId}, skipping`)
        return null
      }
    }

    // Check 2: If new embedding is too similar to existing, skip
    for (const existing of existingEmbeddings) {
      const similarity = cosineSimilarity(cleanEmbedding, existing.embedding)
      if (similarity > SIMILARITY_THRESHOLD) {
        console.log(`Embedding too similar (${(similarity * 100).toFixed(1)}%) to existing, skipping`)
        return null
      }
    }

    // Check 3: If person already has max embeddings, remove oldest
    if (existingEmbeddings.length >= MAX_EMBEDDINGS_PER_PERSON) {
      // Sort by createdAt and remove oldest
      const sorted = existingEmbeddings.sort((a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      )
      const toRemove = sorted.slice(0, existingEmbeddings.length - MAX_EMBEDDINGS_PER_PERSON + 1)
      for (const emb of toRemove) {
        if (emb.id) {
          await db.faceEmbeddings.delete(emb.id)
          console.log(`Removed old embedding ${emb.id} to make room`)
        }
      }
    }

    const faceEmbedding: FaceEmbedding = {
      personId,
      embedding: cleanEmbedding,
      sourceTagId,
      createdAt: new Date().toISOString()
    }

    return await db.faceEmbeddings.add(faceEmbedding)
  },

  // Get all embeddings for a person
  async getEmbeddingsForPerson(personId: number): Promise<FaceEmbedding[]> {
    return await db.faceEmbeddings.where('personId').equals(personId).toArray()
  },

  // Delete embedding
  async deleteEmbedding(id: number): Promise<void> {
    await db.faceEmbeddings.delete(id)
  },

  // Delete all embeddings for a person
  async deleteEmbeddingsForPerson(personId: number): Promise<void> {
    await db.faceEmbeddings.where('personId').equals(personId).delete()
  },

  // Clean up duplicate/redundant embeddings for all persons
  async cleanupEmbeddings(): Promise<{ removed: number; kept: number }> {
    const MAX_EMBEDDINGS_PER_PERSON = 10
    const SIMILARITY_THRESHOLD = 0.95
    const EXPECTED_DIM = EMBEDDING_DIM  // 512

    const allEmbeddings = await db.faceEmbeddings.toArray()

    // First pass: remove embeddings with wrong dimensions
    let removedWrongDim = 0
    for (const emb of allEmbeddings) {
      if (emb.embedding?.length !== EXPECTED_DIM) {
        if (emb.id) {
          await db.faceEmbeddings.delete(emb.id)
          removedWrongDim++
          console.log(`Removed embedding ${emb.id} with wrong dimensions: ${emb.embedding?.length || 0}`)
        }
      }
    }

    if (removedWrongDim > 0) {
      console.log(`Removed ${removedWrongDim} embeddings with wrong dimensions`)
    }

    // Re-fetch valid embeddings
    const validEmbeddings = await db.faceEmbeddings.toArray()
    const embeddingsByPerson = new Map<number, FaceEmbedding[]>()

    // Group by person
    for (const emb of validEmbeddings) {
      const list = embeddingsByPerson.get(emb.personId) || []
      list.push(emb)
      embeddingsByPerson.set(emb.personId, list)
    }

    let removed = 0
    let kept = 0

    for (const [_personId, embeddings] of embeddingsByPerson) {
      // Sort by createdAt (newest first)
      const sorted = embeddings.sort((a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )

      const toKeep: FaceEmbedding[] = []
      const toRemove: number[] = []

      for (const emb of sorted) {
        // Check if too similar to any we're keeping
        let isDuplicate = false
        for (const keptEmb of toKeep) {
          const similarity = cosineSimilarity(emb.embedding, keptEmb.embedding)
          if (similarity > SIMILARITY_THRESHOLD) {
            isDuplicate = true
            break
          }
        }

        if (!isDuplicate && toKeep.length < MAX_EMBEDDINGS_PER_PERSON) {
          toKeep.push(emb)
        } else if (emb.id) {
          toRemove.push(emb.id)
        }
      }

      // Delete redundant embeddings
      for (const id of toRemove) {
        await db.faceEmbeddings.delete(id)
        removed++
      }
      kept += toKeep.length
    }

    const totalRemoved = removed + removedWrongDim
    console.log(`Embedding cleanup: removed ${totalRemoved} (${removedWrongDim} wrong dim, ${removed} duplicates), kept ${kept}`)
    return { removed: totalRemoved, kept }
  }
}

export default faceService
