import { ref, reactive, computed, onUnmounted } from 'vue'
import { faceService, type FaceDetectionResult } from '../services/faceDetection'
import { photoRepository } from '../db/repositories/PhotoRepository'
import { tagRepository } from '../db/repositories/TagRepository'
import { personRepository } from '../db/repositories/PersonRepository'
import { familyRepository } from '../db/repositories/FamilyRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import type { Person, Family } from '../types'

export type ContributeState = 'dropZone' | 'analyzing' | 'form'

export interface ContributeFormData {
  description: string
  dateTaken: string
  dateApproximate: boolean
  yearOnly: boolean
  location: string
  selectedFamilyId: number | null
}

export interface ManualTag {
  personId: number
  // Optional bounding box for face region (percentage-based, 0-100)
  boundingBox?: {
    x: number
    y: number
    width: number
    height: number
  }
}

export interface FaceWithSuggestion extends FaceDetectionResult {
  suggestedPersonId?: number
  suggestedConfidence?: number
  recognitionStatus: 'pending' | 'processing' | 'done' | 'error'
}

export interface ContributeImageState {
  currentState: ContributeState
  selectedFile: File | null
  previewUrl: string | null
  imageDimensions: { width: number; height: number } | null
  detectedFaces: FaceWithSuggestion[]
  faceAssignments: Map<number, number | null> // faceIndex → personId
  manualTags: ManualTag[] // Manual person tags (not from face detection)
  formData: ContributeFormData
  isSubmitting: boolean
  error: string | null
  loadingProgress: string
  initialPersonId: number | null // Person we're adding photo for (pre-select)
}

const placeholders = [
  "Christmas 1987, at grandma's house...",
  "The summer we drove to the coast...",
  "Uncle's 50th birthday party...",
  "First day of school, September...",
  "Family reunion in the backyard...",
]

export function useContributeImage(initialPersonId?: number) {
  const state = reactive<ContributeImageState>({
    currentState: 'dropZone',
    selectedFile: null,
    previewUrl: null,
    imageDimensions: null,
    detectedFaces: [],
    faceAssignments: new Map(),
    manualTags: [],
    formData: {
      description: '',
      dateTaken: '',
      dateApproximate: false,
      yearOnly: false,
      location: '',
      selectedFamilyId: null,
    },
    isSubmitting: false,
    error: null,
    loadingProgress: '',
    initialPersonId: initialPersonId ?? null,
  })

  const persons = ref<Person[]>([])
  const families = ref<Family[]>([])
  // IDs of persons on the "current tree" (initial person's tree + spouses from other families)
  const treePersonIds = ref<Set<number>>(new Set())

  // Load persons and families for the form
  // Only load persons that are part of a family tree (have familyId)
  const loadData = async () => {
    const allPersons = await personRepository.getAll()
    // Filter to only persons with a familyId (part of a tree)
    persons.value = allPersons.filter(p => p.familyId !== undefined && p.familyId !== null)
    families.value = await familyRepository.getAll()

    // Build tree member set: persons on the initial person's tree (including married-in spouses)
    await buildTreePersonIds()
  }

  // Compute which persons are on the "current tree"
  // This expands from the initial person's familyId to include spouses connected via relationships
  const buildTreePersonIds = async () => {
    const pid = state.initialPersonId
    if (!pid) {
      treePersonIds.value = new Set()
      return
    }

    const initialPerson = persons.value.find(p => p.id === pid)
    if (!initialPerson?.familyId) {
      treePersonIds.value = new Set()
      return
    }

    const targetFamilyId = initialPerson.familyId

    // Step 1: all persons with this familyId = core family members
    const coreMembers = persons.value.filter(p => p.familyId === targetFamilyId)
    const ids = new Set<number>(coreMembers.map(p => p.id!).filter(Boolean))

    // Step 2: find spouses connected through relationships
    const allRelationships = await relationshipRepository.getAll()
    for (const rel of allRelationships) {
      // If one side is a core member, include the other side
      if (ids.has(rel.personId1) && !ids.has(rel.personId2)) {
        const other = persons.value.find(p => p.id === rel.personId2)
        if (other?.id) ids.add(other.id)
      } else if (ids.has(rel.personId2) && !ids.has(rel.personId1)) {
        const other = persons.value.find(p => p.id === rel.personId1)
        if (other?.id) ids.add(other.id)
      }
    }

    treePersonIds.value = ids
  }

  // Get random placeholder
  const getPlaceholder = () => {
    return placeholders[Math.floor(Math.random() * placeholders.length)]
  }

  // Check if at least one person is tagged (from detection or manual)
  const hasTaggedPerson = computed(() => {
    // Check face assignments
    for (const [, personId] of state.faceAssignments) {
      if (personId !== null) return true
    }
    // Check manual tags
    return state.manualTags.length > 0
  })

  // Check if photo has any anchor (person, family, or location)
  const hasAnchor = computed(() => {
    return hasTaggedPerson.value ||
           state.formData.location.trim() !== ''
  })

  // Compute derived families from face assignments and manual tags
  const derivedFamilies = computed(() => {
    const familyIds = new Set<number>()

    // From face assignments
    for (const [, personId] of state.faceAssignments) {
      if (personId) {
        const person = persons.value.find(p => p.id === personId)
        if (person?.familyId) familyIds.add(person.familyId)
      }
    }

    // From manual tags
    for (const tag of state.manualTags) {
      const person = persons.value.find(p => p.id === tag.personId)
      if (person?.familyId) familyIds.add(person.familyId)
    }

    return families.value.filter(f => familyIds.has(f.id!))
  })

  // Handle file selection
  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      state.error = 'Please select an image file'
      return
    }

    state.error = null
    state.selectedFile = file
    state.previewUrl = URL.createObjectURL(file)

    // Get image dimensions
    const img = new Image()
    img.src = state.previewUrl
    await new Promise<void>(resolve => {
      img.onload = () => {
        state.imageDimensions = { width: img.naturalWidth, height: img.naturalHeight }
        resolve()
      }
    })

    // Move to analyzing state
    state.currentState = 'analyzing'
    await runAnalysis(img)
  }

  // Run face detection and recognition analysis
  const runAnalysis = async (img: HTMLImageElement) => {
    try {
      state.loadingProgress = 'Initializing face detection...'
      await faceService.initialize()

      state.loadingProgress = 'Detecting faces...'
      const detectedFaces = await faceService.detectFaces(img)

      // Convert to FaceWithSuggestion with pending recognition status
      state.detectedFaces = detectedFaces.map(face => ({
        ...face,
        recognitionStatus: 'pending' as const
      }))

      // Initialize face assignments
      state.faceAssignments = new Map()
      state.detectedFaces.forEach((_, index) => {
        state.faceAssignments.set(index, null)
      })

      state.loadingProgress = ''
      state.currentState = 'form'

      // Load persons and families for form
      await loadData()

      // Run face recognition in background (after UI is shown)
      runRecognition()
    } catch (error) {
      console.error('Face detection error:', error)
      state.error = 'Face detection failed. You can still add the photo manually.'
      state.loadingProgress = ''
      state.currentState = 'form'
      await loadData()
    }
  }

  // Run face recognition for detected faces (in background)
  const runRecognition = async () => {
    for (let i = 0; i < state.detectedFaces.length; i++) {
      const face = state.detectedFaces[i]
      if (face.recognitionStatus !== 'pending') continue

      try {
        face.recognitionStatus = 'processing'

        // Generate embedding for this face
        const embedding = await faceService.generateEmbedding(face.croppedFaceDataUrl)
        face.embedding = embedding

        // Find match in database
        const match = await faceService.findMatch(embedding, 0.4) // Lower threshold during aligned/unaligned transition

        if (match) {
          face.suggestedPersonId = match.person.id
          face.suggestedConfidence = match.confidence
          // Auto-assign if confidence is high enough
          if (match.confidence >= 0.7 && state.faceAssignments.get(i) === null) {
            state.faceAssignments.set(i, match.person.id!)
          }
        } else if (state.initialPersonId && state.faceAssignments.get(i) === null) {
          // If no match found but we have initial person, suggest them for first unassigned face
          const anyAssignedToInitial = Array.from(state.faceAssignments.values()).includes(state.initialPersonId)
          if (!anyAssignedToInitial) {
            face.suggestedPersonId = state.initialPersonId
            face.suggestedConfidence = 0 // Manual suggestion, no confidence
            state.faceAssignments.set(i, state.initialPersonId)
          }
        }

        face.recognitionStatus = 'done'
      } catch (error) {
        console.error('Face recognition error for face', i, error)
        face.recognitionStatus = 'error'
      }
    }

    // If no faces detected but we have initial person, add them as manual tag
    if (state.detectedFaces.length === 0 && state.initialPersonId) {
      addManualTag(state.initialPersonId)
    }
  }

  // Skip analysis and go directly to form
  const skipAnalysis = async () => {
    state.loadingProgress = ''
    state.detectedFaces = []
    state.faceAssignments = new Map()
    state.currentState = 'form'
    await loadData()
  }

  // Update face assignment
  const setFaceAssignment = (faceIndex: number, personId: number | null) => {
    state.faceAssignments.set(faceIndex, personId)
  }

  // Add manual person tag (with optional bounding box for face region)
  const addManualTag = (personId: number, boundingBox?: ManualTag['boundingBox']) => {
    // Don't add duplicates
    if (!state.manualTags.some(t => t.personId === personId)) {
      state.manualTags.push({ personId, boundingBox })
    }
  }

  // Remove manual person tag
  const removeManualTag = (personId: number) => {
    state.manualTags = state.manualTags.filter(t => t.personId !== personId)
  }

  // Remove detected face (skip it)
  const removeFace = (faceIndex: number) => {
    state.detectedFaces = state.detectedFaces.filter((_, i) => i !== faceIndex)
    // Rebuild faceAssignments with new indices
    const oldAssignments = new Map(state.faceAssignments)
    state.faceAssignments = new Map()
    let newIndex = 0
    for (let i = 0; i < oldAssignments.size + 1; i++) {
      if (i === faceIndex) continue
      const personId = oldAssignments.get(i)
      if (personId !== undefined) {
        state.faceAssignments.set(newIndex, personId)
      }
      newIndex++
    }
  }

  // Rotate image and re-run face detection
  const rotateImage = async (direction: 'left' | 'right') => {
    if (!state.previewUrl || !state.selectedFile) return

    state.currentState = 'analyzing'
    state.loadingProgress = 'Rotating image...'

    try {
      // Create a canvas to rotate the image
      const img = new Image()
      img.src = state.previewUrl

      await new Promise<void>(resolve => {
        img.onload = () => resolve()
      })

      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!

      // Swap dimensions for 90 degree rotation
      canvas.width = img.height
      canvas.height = img.width

      // Rotate
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.rotate(direction === 'right' ? Math.PI / 2 : -Math.PI / 2)
      ctx.drawImage(img, -img.width / 2, -img.height / 2)

      // Convert canvas to blob
      const rotatedBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
          if (blob) resolve(blob)
          else reject(new Error('Failed to rotate image'))
        }, state.selectedFile!.type || 'image/jpeg', 0.95)
      })

      // Create new File from rotated blob
      state.selectedFile = new File([rotatedBlob], state.selectedFile!.name, {
        type: state.selectedFile!.type || 'image/jpeg'
      })

      // Update preview URL
      if (state.previewUrl) {
        URL.revokeObjectURL(state.previewUrl)
      }
      state.previewUrl = URL.createObjectURL(rotatedBlob)

      // Update dimensions
      state.imageDimensions = { width: canvas.width, height: canvas.height }

      // Clear existing face data
      state.detectedFaces = []
      state.faceAssignments = new Map()
      state.manualTags = []

      // Re-run face detection
      const newImg = new Image()
      newImg.src = state.previewUrl
      await new Promise<void>(resolve => {
        newImg.onload = () => resolve()
      })

      await runAnalysis(newImg)
    } catch (error) {
      console.error('Rotation error:', error)
      state.error = 'Failed to rotate image'
      state.currentState = 'form'
      state.loadingProgress = ''
    }
  }

  // Create thumbnail from image
  const createThumbnail = async (blob: Blob, maxSize: number = 300): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let { width, height } = img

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
          blob => {
            if (blob) resolve(blob)
            else reject(new Error('Failed to create thumbnail'))
          },
          'image/jpeg',
          0.8
        )
      }
      img.onerror = reject
      img.src = URL.createObjectURL(blob)
    })
  }

  // Convert data URL to Blob
  const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => {
    const response = await fetch(dataUrl)
    return response.blob()
  }

  // Save the photo and tags
  const save = async (): Promise<number | null> => {
    if (!state.selectedFile || !state.imageDimensions) {
      state.error = 'No image selected'
      return null
    }

    // Validate: must have at least one anchor
    if (!hasAnchor.value) {
      state.error = 'Please tag at least one person, select a family, or add a location'
      return null
    }

    state.isSubmitting = true
    state.error = null

    try {
      // Create thumbnail
      const thumbnailBlob = await createThumbnail(state.selectedFile)

      // Create photo
      const photoId = await photoRepository.create({
        imageBlob: state.selectedFile,
        thumbnailBlob,
        originalFilename: state.selectedFile.name,
        dateTaken: state.formData.dateTaken || undefined,
        dateApproximate: state.formData.dateApproximate,
        yearOnly: state.formData.yearOnly,
        description: state.formData.description || undefined,
        location: state.formData.location || undefined,
        width: state.imageDimensions.width,
        height: state.imageDimensions.height,
      })

      // Create tags for each face assignment (from detection)
      for (const [faceIndex, personId] of state.faceAssignments) {
        if (personId !== null) {
          const face = state.detectedFaces[faceIndex]
          if (!face) continue

          // Create cropped face blob
          const croppedFaceBlob = await dataUrlToBlob(face.croppedFaceDataUrl)

          // Create tag
          const tagId = await tagRepository.create({
            personId,
            photoId,
            x: face.boundingBox.x,
            y: face.boundingBox.y,
            width: face.boundingBox.width,
            height: face.boundingBox.height,
            croppedFaceBlob,
            autoDetected: true,
            confidence: face.suggestedConfidence,
          })

          // Save embedding for future face recognition
          if (face.embedding && tagId) {
            await faceService.saveEmbedding(personId, face.embedding, tagId)
          }
        }
      }

      // Create tags for manual person tags
      for (const manualTag of state.manualTags) {
        // Check if this person isn't already tagged via face detection
        const alreadyTagged = Array.from(state.faceAssignments.values()).includes(manualTag.personId)
        if (!alreadyTagged) {
          // Use bounding box if provided, otherwise full image
          const box = manualTag.boundingBox || { x: 0, y: 0, width: 100, height: 100 }
          await tagRepository.create({
            personId: manualTag.personId,
            photoId,
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            autoDetected: false,
          })
        }
      }

      return photoId
    } catch (error) {
      console.error('Save error:', error)
      state.error = 'Failed to save photo. Please try again.'
      return null
    } finally {
      state.isSubmitting = false
    }
  }

  // Reset state
  const reset = () => {
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl)
    }
    state.currentState = 'dropZone'
    state.selectedFile = null
    state.previewUrl = null
    state.imageDimensions = null
    state.detectedFaces = []
    state.faceAssignments = new Map()
    state.manualTags = []
    state.formData = {
      description: '',
      dateTaken: '',
      dateApproximate: false,
      yearOnly: false,
      location: '',
      selectedFamilyId: null,
    }
    state.isSubmitting = false
    state.error = null
    state.loadingProgress = ''
    // Keep initialPersonId - it's set from outside
  }

  // Set initial person (for when adding from person's profile)
  const setInitialPerson = (personId: number | null) => {
    state.initialPersonId = personId
  }

  // Cleanup on unmount
  onUnmounted(() => {
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl)
    }
  })

  return {
    state,
    persons,
    families,
    derivedFamilies,
    treePersonIds,
    hasAnchor,
    hasTaggedPerson,
    getPlaceholder,
    handleFile,
    skipAnalysis,
    setFaceAssignment,
    addManualTag,
    removeManualTag,
    removeFace,
    rotateImage,
    save,
    reset,
    setInitialPerson,
  }
}
