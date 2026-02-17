<script setup lang="ts">
import { ref, onMounted, computed, watch, toRaw, onUnmounted } from 'vue'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import { tagRepository } from '../../db/repositories/TagRepository'
import { documentRepository } from '../../db/repositories/DocumentRepository'
import { lifeEventRepository } from '../../db/repositories/LifeEventRepository'
import { usePersonSelection } from '../../composables/usePersonSelection'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { useAuth } from '../../composables/useAuth'
import PhotoGalleryOverlay from '../photo/PhotoGalleryOverlay.vue'
import PhotoDateBadge from '../photo/PhotoDateBadge.vue'
import DocumentDetailModal from '../document/DocumentDetailModal.vue'
import LifeFramePanel from './LifeFramePanel.vue'
import AddLifeEventModal from './AddLifeEventModal.vue'
import type { Person, Photo, Tag, Relationship, Document, LifeEvent, LifeEventType } from '../../types'
import { relationshipLabels, getDisplayName, documentTypeLabels } from '../../types'
import { geocodingService } from '../../services/geocodingService'

const { isLoggedIn } = useAuth()

const props = defineProps<{
  personId: number
}>()

const emit = defineEmits<{
  close: []
  editPerson: [person: Person]
  addPhoto: [personId: number]
}>()

const { selectPerson } = usePersonSelection()
const { getFamilyNameById } = useFamilyTree()

const person = ref<Person | null>(null)
const photos = ref<Photo[]>([])
const tags = ref<Tag[]>([])
const relationships = ref<Relationship[]>([])
const documents = ref<Document[]>([])
const relatedPersons = ref<Map<number, Person>>(new Map())
const isLoading = ref(true)
const profilePicUrl = ref<string | null>(null)


// Anecdote state
const showAddAnecdote = ref(false)
const newAnecdoteContent = ref('')
const newAnecdoteSource = ref('')

// Social media state
const showSocialMediaEdit = ref(false)
const editFacebookUrl = ref('')
const editInstagramUrl = ref('')
const isSavingSocial = ref(false)

// Tab state
type TabType = 'bio' | 'photos' | 'artefacts' | 'relationships' | 'lifeFrame'
const activeTab = ref<TabType>('bio')


// Photo gallery overlay state
const showGalleryOverlay = ref(false)
const galleryInitialIndex = ref(0)

// Photo lazy loading state
const PHOTOS_PER_PAGE = 15
const visiblePhotoCount = ref(PHOTOS_PER_PAGE)
const photoScrollSentinel = ref<HTMLElement | null>(null)
let photoObserver: IntersectionObserver | null = null

// Document modal state
const showDocumentModal = ref(false)
const selectedDocumentId = ref<number | null>(null)

// Life events state
const lifeEvents = ref<LifeEvent[]>([])
const showAddLifeEvent = ref(false)
const showAddLifeEventModal = ref(false)

const personBirthYear = computed(() => {
  if (!person.value?.birthDate) return null
  const y = new Date(person.value.birthDate).getFullYear()
  return isNaN(y) ? null : y
})
const isAddingLifeEvent = ref(false)
const newLifeEvent = ref({
  type: 'residence' as LifeEventType,
  location: '',
  yearStart: new Date().getFullYear(),
  yearEnd: undefined as number | undefined,
  description: '',
})

const lifeEventTypeOptions: { value: LifeEventType; label: string; icon: string }[] = [
  { value: 'birth', label: 'Rođenje', icon: '\u{1F476}' },
  { value: 'school', label: 'Obrazovanje', icon: '\u{1F393}' },
  { value: 'work', label: 'Posao', icon: '\u{1F4BC}' },
  { value: 'marriage', label: 'Brak', icon: '\u{1F492}' },
  { value: 'residence', label: 'Prebivalište', icon: '\u{1F3E0}' },
  { value: 'military', label: 'Vojska', icon: '\u{1F396}\uFE0F' },
  { value: 'death', label: 'Smrt', icon: '\u{1F54A}\uFE0F' },
  { value: 'other', label: 'Ostalo', icon: '\u{1F4CD}' },
]


const openGallery = (index: number) => {
  galleryInitialIndex.value = index
  showGalleryOverlay.value = true
}

const closeGallery = () => {
  showGalleryOverlay.value = false
}

// All photos sorted by date
const sortedPhotos = computed(() => {
  return [...photos.value].sort((a, b) => {
    if (!a.dateTaken && !b.dateTaken) return 0
    if (!a.dateTaken) return 1
    if (!b.dateTaken) return -1
    return new Date(a.dateTaken).getTime() - new Date(b.dateTaken).getTime()
  })
})

// Compute visible photos with aspect ratio and face-focused crop for justified grid
const photosWithAspect = computed(() => {
  const THUMBNAIL_HEIGHT = 120
  // Target: face should be ~10% of thumbnail AREA
  // sqrt(10%) ≈ 31.6% of height, so target height = 38px
  const TARGET_FACE_HEIGHT = Math.sqrt(0.10) * THUMBNAIL_HEIGHT // ~38px

  return sortedPhotos.value
    .slice(0, visiblePhotoCount.value)
    .map(photo => {
      const ratio = photo.width / photo.height

      // Find the tag for this person in this photo to get face position
      const tag = tags.value.find(t => t.photoId === photo.id && t.personId === props.personId)

      let objectPosition = '50% 50%'
      let scale = 1

      if (tag) {
        // Face center position (as percentage)
        const faceCenterX = tag.x + (tag.width / 2)
        const faceCenterY = tag.y + (tag.height / 2)
        objectPosition = `${faceCenterX}% ${faceCenterY}%`

        // Current face height in thumbnail (with object-fit:cover)
        const currentFaceHeight = (tag.height / 100) * THUMBNAIL_HEIGHT

        // Calculate scale to reach target
        scale = TARGET_FACE_HEIGHT / currentFaceHeight
        // Clamp between 0.5x (don't zoom out too much) and 4x (don't zoom in too much)
        scale = Math.min(Math.max(scale, 0.5), 4)
      }

      return { ...photo, aspectRatio: ratio, objectPosition, scale }
    })
})

// Check if there are more photos to load
const hasMorePhotos = computed(() => visiblePhotoCount.value < sortedPhotos.value.length)

// Load more photos
const loadMorePhotos = () => {
  if (hasMorePhotos.value) {
    visiblePhotoCount.value += PHOTOS_PER_PAGE
  }
}

// Setup intersection observer for infinite scroll
const setupPhotoObserver = () => {
  if (photoObserver) {
    photoObserver.disconnect()
  }

  photoObserver = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && hasMorePhotos.value) {
      loadMorePhotos()
    }
  }, { rootMargin: '100px' })

  if (photoScrollSentinel.value) {
    photoObserver.observe(photoScrollSentinel.value)
  }
}

// Watch for sentinel element and set up observer
watch(photoScrollSentinel, (el) => {
  if (el && activeTab.value === 'photos') {
    setupPhotoObserver()
  }
})

// Reset visible count when person changes
watch(() => props.personId, () => {
  visiblePhotoCount.value = PHOTOS_PER_PAGE
})

// Cleanup observer on unmount
onUnmounted(() => {
  if (photoObserver) {
    photoObserver.disconnect()
  }
})

onMounted(async () => {
  await loadPerson()
})

watch(() => props.personId, async () => {
  isLoading.value = true
  showAddAnecdote.value = false
  await loadPerson()
})

const loadPerson = async () => {
  try {
    console.log('Loading person:', props.personId)
    const result = await personRepository.getWithDetails(props.personId)
    if (!result) {
      emit('close')
      return
    }

    // Ensure anecdotes is always an array (for old records)
    person.value = {
      ...result.person,
      anecdotes: result.person.anecdotes || [],
    }
    photos.value = result.photos
    tags.value = result.tags
    relationships.value = result.relationships

    // Load profile picture
    if (profilePicUrl.value) {
      URL.revokeObjectURL(profilePicUrl.value)
      profilePicUrl.value = null
    }
    if (result.person.profilePictureTagId) {
      const tag = await tagRepository.getById(result.person.profilePictureTagId)
      if (tag?.croppedFaceBlob) {
        profilePicUrl.value = URL.createObjectURL(tag.croppedFaceBlob)
      }
    }

    // Load related persons
    relatedPersons.value.clear()
    const relatedIds = new Set<number>()
    for (const rel of relationships.value) {
      relatedIds.add(relationshipRepository.getOtherPersonId(rel, props.personId))
    }

    for (const relId of relatedIds) {
      const relPerson = await personRepository.getById(relId)
      if (relPerson) {
        relatedPersons.value.set(relId, relPerson)
      }
    }

    // Load related documents
    console.log('Loading documents...')
    documents.value = await documentRepository.getByPersonId(props.personId)
    console.log('Loaded', documents.value.length, 'documents')

    // Load life events
    await loadLifeEvents()

    isLoading.value = false
    console.log('Person loaded successfully')
  } catch (error) {
    console.error('Error loading person:', error)
    isLoading.value = false
  }
}

const getPhotoUrl = (photo: Photo) => {
  return URL.createObjectURL(photo.thumbnailBlob || photo.imageBlob)
}

const formatLifespan = computed(() => {
  if (!person.value) return ''
  const parts = []
  if (person.value.birthDate) {
    const year = new Date(person.value.birthDate).getFullYear()
    parts.push(`b. ${year}`)
  }
  if (person.value.deathDate) {
    const year = new Date(person.value.deathDate).getFullYear()
    parts.push(`d. ${year}`)
  }
  return parts.join(' — ')
})

const getRelationshipLabel = (rel: Relationship) => {
  const type = relationshipRepository.getRelationshipLabel(rel, props.personId)
  return relationshipLabels[type]
}

// Sort relationships alphabetically by label
const sortedRelationships = computed(() => {
  return [...relationships.value].sort((a, b) => {
    const labelA = getRelationshipLabel(a)
    const labelB = getRelationshipLabel(b)
    return labelA.localeCompare(labelB)
  })
})

const getRelatedPerson = (rel: Relationship) => {
  const otherId = relationshipRepository.getOtherPersonId(rel, props.personId)
  return relatedPersons.value.get(otherId)
}

// Navigate to related person (updates selection, stays in graph)
const navigateToRelated = (relatedId: number) => {
  selectPerson(relatedId)
}


// Anecdote functions
const addAnecdote = async () => {
  if (!person.value?.id || !newAnecdoteContent.value.trim()) return

  try {
    const anecdote = {
      id: crypto.randomUUID(),
      content: newAnecdoteContent.value.trim(),
      source: newAnecdoteSource.value.trim() || undefined,
      date: new Date().toISOString(),
    }

    // Convert reactive array to plain objects for IndexedDB storage
    const currentAnecdotes = toRaw(person.value.anecdotes || []).map(a => ({ ...a }))
    console.log('Adding anecdote, current count:', currentAnecdotes.length)
    await personRepository.update(person.value.id, {
      anecdotes: [...currentAnecdotes, anecdote],
    })
    console.log('Anecdote added successfully')

    await loadPerson()
    newAnecdoteContent.value = ''
    newAnecdoteSource.value = ''
    showAddAnecdote.value = false
  } catch (error) {
    console.error('Error adding anecdote:', error)
  }
}

// Social media functions
const openSocialMediaEdit = () => {
  if (person.value) {
    editFacebookUrl.value = person.value.facebookUrl || ''
    editInstagramUrl.value = person.value.instagramUrl || ''
    showSocialMediaEdit.value = true
  }
}

const saveSocialMedia = async () => {
  if (!person.value?.id || isSavingSocial.value) return
  isSavingSocial.value = true

  try {
    await personRepository.update(person.value.id, {
      facebookUrl: editFacebookUrl.value.trim() || undefined,
      instagramUrl: editInstagramUrl.value.trim() || undefined,
    })
    await loadPerson()
    showSocialMediaEdit.value = false
  } catch (error) {
    console.error('Error saving social media:', error)
  } finally {
    isSavingSocial.value = false
  }
}

const cancelSocialMediaEdit = () => {
  showSocialMediaEdit.value = false
  editFacebookUrl.value = ''
  editInstagramUrl.value = ''
}

// Extract username from Facebook/Instagram URL for display
const getFacebookUsername = (url: string) => {
  try {
    const match = url.match(/facebook\.com\/([^/?]+)/)
    return match ? match[1] : url
  } catch {
    return url
  }
}

const getInstagramUsername = (url: string) => {
  try {
    const match = url.match(/instagram\.com\/([^/?]+)/)
    return match ? '@' + match[1] : url
  } catch {
    return url
  }
}

// Open document in modal
const openDocumentModal = (documentId: number) => {
  selectedDocumentId.value = documentId
  showDocumentModal.value = true
}

const closeDocumentModal = () => {
  showDocumentModal.value = false
  selectedDocumentId.value = null
}

const handleDocumentDeleted = async () => {
  // Reload documents after deletion
  documents.value = await documentRepository.getByPersonId(props.personId)
}


// Life event functions
const loadLifeEvents = async () => {
  lifeEvents.value = await lifeEventRepository.getByPersonId(props.personId)
}

const addLifeEvent = async () => {
  if (!person.value?.id || !newLifeEvent.value.location.trim() || isAddingLifeEvent.value) return
  isAddingLifeEvent.value = true

  try {
    // Try to geocode location
    let lat: number | undefined
    let lng: number | undefined
    const geocoded = await geocodingService.geocode(newLifeEvent.value.location.trim())
    if (geocoded) {
      lat = geocoded.lat
      lng = geocoded.lng
    }

    await lifeEventRepository.create({
      personId: person.value.id,
      type: newLifeEvent.value.type,
      location: newLifeEvent.value.location.trim(),
      lat,
      lng,
      yearStart: newLifeEvent.value.yearStart,
      yearEnd: newLifeEvent.value.yearEnd || undefined,
      description: newLifeEvent.value.description.trim() || undefined,
    })

    await loadLifeEvents()
    resetLifeEventForm()
  } catch (error) {
    console.error('Error adding life event:', error)
  } finally {
    isAddingLifeEvent.value = false
  }
}

const deleteLifeEvent = async (id: number) => {
  try {
    await lifeEventRepository.delete(id)
    await loadLifeEvents()
  } catch (error) {
    console.error('Error deleting life event:', error)
  }
}

const resetLifeEventForm = () => {
  showAddLifeEvent.value = false
  newLifeEvent.value = {
    type: 'residence',
    location: '',
    yearStart: new Date().getFullYear(),
    yearEnd: undefined,
    description: '',
  }
}

const getLifeEventIcon = (type: LifeEventType): string => {
  return lifeEventTypeOptions.find(o => o.value === type)?.icon || '\u{1F4CD}'
}

// Get document thumbnail URL
const getDocumentThumbnailUrl = (doc: Document) => {
  if (doc.thumbnailBlob) {
    return URL.createObjectURL(doc.thumbnailBlob)
  }
  return null
}
</script>

<template>
  <div class="h-full flex flex-col bg-theme-secondary border-r border-theme overflow-hidden">
    <!-- Header with close button -->
    <header class="flex-shrink-0 p-4 border-b border-theme flex items-start justify-between gap-4">
      <div v-if="person && !isLoading" class="flex-1 min-w-0 flex gap-3">
        <!-- Profile Picture (2x size for encyclopedia style) -->
        <div class="flex-shrink-0">
          <div
            v-if="profilePicUrl"
            class="w-28 h-28 rounded-full overflow-hidden border-2 border-theme"
          >
            <img :src="profilePicUrl" :alt="getDisplayName(person)" class="w-full h-full object-cover" />
          </div>
          <div
            v-else
            class="w-28 h-28 rounded-full bg-theme-tertiary border-2 border-theme flex items-center justify-center"
          >
            <span class="text-3xl font-semibold text-theme-muted">
              {{ person.firstName[0] }}{{ person.lastName[0] }}
            </span>
          </div>
        </div>
        <!-- Name and details -->
        <div class="flex-1 min-w-0">
          <h2 class="text-2xl font-serif font-semibold text-theme-primary truncate">
            {{ getDisplayName(person) }}
          </h2>
          <p v-if="person.nickname" class="text-xs text-theme-muted">
            "{{ person.nickname }}"
          </p>
          <p v-if="formatLifespan" class="text-xs text-theme-muted uppercase tracking-wider mt-1">
            {{ formatLifespan }}
          </p>
          <p v-if="person.birthPlace" class="text-xs text-theme-muted mt-0.5">
            {{ person.birthPlace }}
          </p>
          <p
            v-if="person.residenceLocation"
            class="text-xs text-theme-muted mt-0.5 cursor-help"
            :title="person.residenceLocation"
          >
            Živi: {{ person.residenceLocation.split(',')[0] }}
          </p>

          <!-- Social Media Links -->
          <div class="flex items-center gap-2 mt-2">
            <!-- Facebook -->
            <a
              v-if="person.facebookUrl"
              :href="person.facebookUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-center gap-1 px-2 py-1 rounded-full text-xs bg-[#1877f2]/10 text-[#1877f2] hover:bg-[#1877f2]/20 transition-colors"
              :title="person.facebookUrl"
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
              </svg>
              <span>{{ getFacebookUsername(person.facebookUrl) }}</span>
            </a>

            <!-- Instagram -->
            <a
              v-if="person.instagramUrl"
              :href="person.instagramUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-center gap-1 px-2 py-1 rounded-full text-xs bg-gradient-to-r from-[#f09433]/10 via-[#e6683c]/10 to-[#bc1888]/10 text-[#e6683c] hover:from-[#f09433]/20 hover:via-[#e6683c]/20 hover:to-[#bc1888]/20 transition-colors"
              :title="person.instagramUrl"
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
              </svg>
              <span>{{ getInstagramUsername(person.instagramUrl) }}</span>
            </a>

            <!-- Social media edit button -->
            <button
              v-if="isLoggedIn"
              @click="openSocialMediaEdit"
              class="flex items-center gap-1 px-2 py-1 rounded-full text-xs bg-theme-tertiary text-theme-muted hover:text-theme-primary hover:bg-theme-primary/10 transition-colors"
              title="Add/Edit social media links"
            >
              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span v-if="!person.facebookUrl && !person.instagramUrl">Add socials</span>
            </button>

            <!-- Edit basic info button -->
            <button
              v-if="isLoggedIn"
              @click="emit('editPerson', person)"
              class="flex items-center gap-1 px-2 py-1 rounded-full text-xs bg-[var(--accent-bg)]/10 text-[var(--accent-bg)] hover:bg-[var(--accent-bg)]/20 transition-colors"
              title="Izmeni osnovne podatke"
            >
              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              <span>Izmeni</span>
            </button>
          </div>
        </div>
      </div>
      <div v-else class="flex-1">
        <div class="h-6 w-32 bg-theme-tertiary animate-pulse rounded"></div>
      </div>
      <button
        @click="emit('close')"
        class="flex-shrink-0 p-1 text-theme-muted hover:text-theme-primary transition-colors"
        title="Close"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </header>

    <!-- Tab Bar (right below header) -->
    <div v-if="person && !isLoading" class="border-b border-theme bg-theme-primary flex-shrink-0">
      <div class="flex">
        <button
          @click="activeTab = 'bio'"
          class="flex-1 px-3 py-2.5 text-sm font-medium transition-colors relative"
          :class="activeTab === 'bio'
            ? 'text-theme-primary'
            : 'text-theme-muted hover:text-theme-secondary'"
        >
          Detalji
          <div
            v-if="activeTab === 'bio'"
            class="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-bg)]"
          ></div>
        </button>
        <button
          @click="activeTab = 'photos'"
          class="flex-1 px-3 py-2.5 text-sm font-medium transition-colors relative"
          :class="activeTab === 'photos'
            ? 'text-theme-primary'
            : 'text-theme-muted hover:text-theme-secondary'"
        >
          Slike
          <span v-if="photos.length > 0" class="text-xs ml-1 opacity-60">({{ photos.length }})</span>
          <div
            v-if="activeTab === 'photos'"
            class="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-bg)]"
          ></div>
        </button>
        <button
          @click="activeTab = 'artefacts'"
          class="flex-1 px-3 py-2.5 text-sm font-medium transition-colors relative"
          :class="activeTab === 'artefacts'
            ? 'text-theme-primary'
            : 'text-theme-muted hover:text-theme-secondary'"
        >
          Dokumenta
          <span v-if="documents.length > 0" class="text-xs ml-1 opacity-60">({{ documents.length }})</span>
          <div
            v-if="activeTab === 'artefacts'"
            class="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-bg)]"
          ></div>
        </button>
        <button
          @click="activeTab = 'relationships'"
          class="flex-1 px-3 py-2.5 text-sm font-medium transition-colors relative"
          :class="activeTab === 'relationships'
            ? 'text-theme-primary'
            : 'text-theme-muted hover:text-theme-secondary'"
        >
          Veze
          <span v-if="relationships.length > 0" class="text-xs ml-1 opacity-60">({{ relationships.length }})</span>
          <div
            v-if="activeTab === 'relationships'"
            class="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-bg)]"
          ></div>
        </button>
        <button
          @click="activeTab = 'lifeFrame'"
          class="flex-1 px-3 py-2.5 text-sm font-medium transition-colors relative"
          :class="activeTab === 'lifeFrame'
            ? 'text-theme-primary'
            : 'text-theme-muted hover:text-theme-secondary'"
        >
          Životni put
          <span v-if="lifeEvents.length > 0" class="text-xs ml-1 opacity-60">({{ lifeEvents.length }})</span>
          <div
            v-if="activeTab === 'lifeFrame'"
            class="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-bg)]"
          ></div>
        </button>
      </div>
    </div>

    <!-- Scrollable content -->
    <div v-if="person && !isLoading" class="flex-1 overflow-y-auto">
      <!-- Biography & Stories Tab -->
      <div v-if="activeTab === 'bio'" class="p-4 space-y-6">
        <!-- Personal Details -->
        <div>
          <h3 class="text-sm font-semibold text-theme-muted uppercase tracking-wider mb-3">Lični podaci</h3>
          <div class="detail-grid">
            <div class="detail-row">
              <span class="detail-label">Ime i prezime</span>
              <span class="detail-value">{{ getDisplayName(person) }}</span>
            </div>
            <div v-if="person.nickname" class="detail-row">
              <span class="detail-label">Nadimak</span>
              <span class="detail-value">{{ person.nickname }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Pol</span>
              <span class="detail-value" :class="!person.gender ? 'detail-empty' : ''">
                {{ person.gender === 'male' ? 'Muški' : person.gender === 'female' ? 'Ženski' : 'Nepoznato' }}
              </span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Datum rođenja</span>
              <span class="detail-value" :class="!person.birthDate ? 'detail-empty' : ''">
                {{ person.birthDate ? new Date(person.birthDate).toLocaleDateString('sr-Latn-RS', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Nepoznato' }}
              </span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Mesto rođenja</span>
              <span class="detail-value" :class="!person.birthPlace ? 'detail-empty' : ''">
                {{ person.birthPlace || 'Nepoznato' }}
              </span>
            </div>
            <div v-if="person.deathDate" class="detail-row">
              <span class="detail-label">Datum smrti</span>
              <span class="detail-value">
                {{ new Date(person.deathDate).toLocaleDateString('sr-Latn-RS', { day: 'numeric', month: 'long', year: 'numeric' }) }}
              </span>
            </div>
            <div v-if="person.residenceLocation" class="detail-row">
              <span class="detail-label">Mesto stanovanja</span>
              <span class="detail-value">{{ person.residenceLocation }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Prezime</span>
              <span class="detail-value" :class="!person.lastName ? 'detail-empty' : ''">
                {{ person.lastName || 'Nepoznato' }}
              </span>
            </div>
            <div v-if="getFamilyNameById(person.familyId) && getFamilyNameById(person.familyId)!.toLowerCase() !== (person.lastName || '').toLowerCase()" class="detail-row">
              <span class="detail-label">Na stablu</span>
              <span class="detail-value detail-accent">{{ getFamilyNameById(person.familyId) }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Fotografije</span>
              <span class="detail-value" :class="photos.length === 0 ? 'detail-empty' : ''">
                {{ photos.length > 0 ? photos.length + (photos.length === 1 ? ' fotografija' : photos.length < 5 ? ' fotografije' : ' fotografija') : 'Nema' }}
              </span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Veze</span>
              <span class="detail-value" :class="relationships.length === 0 ? 'detail-empty' : ''">
                {{ relationships.length > 0 ? relationships.length + (relationships.length === 1 ? ' veza' : relationships.length < 5 ? ' veze' : ' veza') : 'Nema' }}
              </span>
            </div>
          </div>
        </div>

        <!-- Biography -->
        <div>
          <h3 class="text-sm font-semibold text-theme-muted uppercase tracking-wider mb-2">Biografija</h3>
          <p v-if="person.bio" class="text-xs text-theme-secondary leading-relaxed whitespace-pre-wrap">{{ person.bio }}</p>
          <p v-else class="text-sm text-theme-muted italic">Biografija još nije napisana.</p>
        </div>

        <!-- Stories / Anecdotes -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h3 class="text-sm font-semibold text-theme-muted uppercase tracking-wider">
              Priče i sećanja
              <span v-if="person.anecdotes.length > 0" class="font-normal">({{ person.anecdotes.length }})</span>
            </h3>
            <button
              v-if="isLoggedIn && !showAddAnecdote"
              @click="showAddAnecdote = true"
              class="text-sm text-[var(--accent-text)] hover:underline"
            >
              + Dodaj priču
            </button>
          </div>

          <!-- Add anecdote form -->
          <div v-if="showAddAnecdote" class="mb-4 p-4 border border-theme rounded-lg bg-theme-tertiary">
            <textarea
              v-model="newAnecdoteContent"
              rows="3"
              placeholder="Podeli priču ili sećanje..."
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] resize-none mb-3 rounded-lg"
            ></textarea>
            <input
              v-model="newAnecdoteSource"
              type="text"
              placeholder="Izvor (opciono, npr. 'Ispričao ujak Jovan')"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] mb-3 rounded-lg"
            />
            <div class="flex gap-2">
              <button
                @click="addAnecdote"
                :disabled="!newAnecdoteContent.trim()"
                class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-80 disabled:opacity-50"
              >
                Dodaj
              </button>
              <button
                @click="showAddAnecdote = false"
                class="px-4 py-2 text-sm text-theme-muted hover:text-theme-primary"
              >
                Otkaži
              </button>
            </div>
          </div>

          <!-- Anecdotes list -->
          <div v-if="person.anecdotes.length > 0" class="space-y-4">
            <blockquote
              v-for="anecdote in person.anecdotes"
              :key="anecdote.id"
              class="border-l-2 border-theme-strong pl-3 py-1 group"
            >
              <p class="text-xs text-theme-secondary leading-relaxed">
                "{{ anecdote.content }}"
              </p>
              <div class="mt-2 flex items-center justify-between">
                <span v-if="anecdote.source" class="text-xs text-theme-muted">
                  — {{ anecdote.source }}
                </span>
                <span v-else></span>
              </div>
            </blockquote>
          </div>
          <p v-else-if="!showAddAnecdote" class="text-sm text-theme-muted italic">
            Još nema priča. Dodaj sećanja i anegdote o ovoj osobi.
          </p>
        </div>

      </div>

      <!-- Tab Content -->
        <!-- Photos Tab -->
        <div v-if="activeTab === 'photos'" class="p-4">
          <!-- Add photo button (header) -->
          <div v-if="isLoggedIn" class="flex justify-end mb-3">
            <button
              @click="emit('addPhoto', props.personId)"
              class="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-90 transition-opacity"
            >
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Dodaj sliku
            </button>
          </div>
          <div v-if="photos.length > 0">
            <div class="justified-grid">
              <div
                v-for="(photo, index) in photosWithAspect"
                :key="photo.id"
                @click="openGallery(index)"
                class="justified-grid-item cursor-pointer relative"
                :style="{ flexGrow: photo.aspectRatio, width: (photo.aspectRatio * 120) + 'px' }"
              >
                <img
                  :src="getPhotoUrl(photo)"
                  :alt="photo.description || 'Photo'"
                  :style="{
                    objectPosition: photo.objectPosition,
                    transform: `scale(${photo.scale})`,
                    transformOrigin: photo.objectPosition
                  }"
                  loading="lazy"
                  class="hover:opacity-90 transition-opacity"
                />
                <PhotoDateBadge
                  :date="photo.dateTaken"
                  :approximate="photo.dateApproximate"
                  :year-only="photo.yearOnly"
                />
              </div>
            </div>
            <!-- Scroll sentinel for infinite loading -->
            <div
              v-if="hasMorePhotos"
              ref="photoScrollSentinel"
              class="flex items-center justify-center py-4 text-xs text-theme-muted"
            >
              Loading more photos...
            </div>
            <p v-if="!hasMorePhotos && photos.length > PHOTOS_PER_PAGE" class="text-center text-xs text-theme-muted py-2">
              {{ photos.length }} photos
            </p>
          </div>
          <div v-else class="text-center py-8">
            <p class="text-sm text-theme-muted italic mb-4">
              Nema fotografija povezanih sa ovom osobom.
            </p>
            <button
              v-if="isLoggedIn"
              @click="emit('addPhoto', props.personId)"
              class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-90 transition-opacity"
            >
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Dodaj prvu fotografiju
            </button>
          </div>
        </div>

        <!-- Artefacts Tab -->
        <div v-if="activeTab === 'artefacts'" class="p-4">
          <div v-if="documents.length > 0" class="space-y-2">
            <div
              v-for="doc in documents"
              :key="doc.id"
              @click="openDocumentModal(doc.id!)"
              class="flex items-center gap-3 p-3 border border-theme rounded-lg hover:bg-theme-tertiary cursor-pointer transition-colors group"
            >
              <!-- Document thumbnail or icon -->
              <div class="w-12 h-12 flex-shrink-0 bg-theme-tertiary border border-theme rounded flex items-center justify-center overflow-hidden">
                <img
                  v-if="getDocumentThumbnailUrl(doc)"
                  :src="getDocumentThumbnailUrl(doc)!"
                  :alt="doc.title"
                  class="w-full h-full object-cover"
                />
                <svg v-else class="w-6 h-6 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <!-- Document info -->
              <div class="flex-1 min-w-0">
                <p class="text-sm text-theme-primary truncate group-hover:underline">
                  {{ doc.title }}
                </p>
                <p class="text-xs text-theme-muted">
                  {{ documentTypeLabels[doc.type] }}
                  <span v-if="doc.date"> · {{ new Date(doc.date).getFullYear() }}</span>
                </p>
              </div>
              <!-- Arrow -->
              <svg class="w-4 h-4 text-theme-muted flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </div>
          <div v-else class="text-center py-8">
            <p class="text-sm text-theme-muted italic mb-3">
              Nema dokumenata povezanih sa ovom osobom.
            </p>
            <router-link
              to="/documents"
              class="text-sm text-[var(--accent-text)] hover:underline no-underline"
            >
              Pregledaj sva dokumenta →
            </router-link>
          </div>
        </div>

        <!-- Relationships Tab -->
        <div v-if="activeTab === 'relationships'" class="p-4">
          <!-- Existing relationships list -->
          <div v-if="sortedRelationships.length > 0" class="space-y-2">
            <div
              v-for="rel in sortedRelationships"
              :key="rel.id"
              class="flex items-center justify-between p-3 border border-theme rounded-lg hover:bg-theme-tertiary transition-colors"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span class="text-xs text-theme-muted uppercase tracking-wide w-24 flex-shrink-0">{{ getRelationshipLabel(rel) }}</span>
                <button
                  v-if="getRelatedPerson(rel)"
                  @click="navigateToRelated(getRelatedPerson(rel)!.id!)"
                  class="text-sm text-theme-primary hover:underline truncate"
                >
                  {{ getDisplayName(getRelatedPerson(rel)!) }}
                </button>
              </div>
            </div>
          </div>
          <p v-else class="text-sm text-theme-muted italic text-center py-8">
            Još nema definisanih veza.
          </p>

        </div>

        <!-- Životni put Tab -->
        <div v-if="activeTab === 'lifeFrame'" class="p-4">
          <!-- Life events list -->
          <div v-if="lifeEvents.length > 0" class="space-y-2">
            <div
              v-for="event in lifeEvents"
              :key="event.id"
              class="flex items-center gap-3 p-3 border border-theme rounded-lg bg-theme-primary group"
            >
              <span class="text-lg flex-shrink-0">{{ getLifeEventIcon(event.type) }}</span>
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold text-theme-muted tabular-nums">
                    {{ event.yearStart }}{{ event.yearEnd ? `–${event.yearEnd}` : '' }}
                  </span>
                </div>
                <p class="text-sm text-theme-primary truncate">{{ event.title || event.location }}</p>
                <p v-if="event.title || event.description" class="text-xs text-theme-muted truncate">
                  {{ [event.title ? event.location : null, event.description].filter(Boolean).join(' · ') }}
                </p>
              </div>
              <button
                v-if="isLoggedIn"
                @click="deleteLifeEvent(event.id!)"
                class="flex-shrink-0 p-1 text-theme-muted hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                title="Obriši"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          <p v-else class="text-sm text-theme-muted italic">
            Životni put nije popunjen.
          </p>

          <!-- Add new card -->
          <button
            v-if="isLoggedIn"
            @click="showAddLifeEventModal = true"
            class="flex items-center gap-3 p-3 border border-dashed border-theme rounded-lg w-full text-left hover:bg-theme-tertiary transition-colors"
            :class="lifeEvents.length > 0 ? 'mt-2' : 'mt-0'"
          >
            <span class="text-lg flex-shrink-0 opacity-40">+</span>
            <span class="text-sm text-theme-muted">Dodaj novi događaj</span>
          </button>

          <!-- Add Life Event Modal -->
          <AddLifeEventModal
            :show="showAddLifeEventModal"
            :person-id="personId"
            :birth-year="personBirthYear"
            :existing-events="lifeEvents"
            @close="showAddLifeEventModal = false"
            @added="loadLifeEvents()"
          />
        </div>

    </div>

    <!-- Loading state -->
    <div v-else class="flex-1 flex items-center justify-center">
      <div class="text-theme-muted">Loading...</div>
    </div>

    <!-- Photo Gallery Overlay -->
    <PhotoGalleryOverlay
      v-if="showGalleryOverlay && person && photos.length > 0"
      :person="person"
      :photos="photos"
      :initial-index="galleryInitialIndex"
      @close="closeGallery"
    />

    <!-- Document Detail Modal -->
    <DocumentDetailModal
      v-if="showDocumentModal && selectedDocumentId"
      :document-id="selectedDocumentId"
      @close="closeDocumentModal"
      @person-click="(id) => { closeDocumentModal(); selectPerson(id) }"
      @deleted="handleDocumentDeleted"
    />

    <!-- Social Media Edit Modal -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="showSocialMediaEdit"
          class="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          @click.self="cancelSocialMediaEdit"
        >
          <div class="bg-theme-secondary rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <!-- Header -->
            <div class="p-4 border-b border-theme flex items-center justify-between">
              <h3 class="text-lg font-semibold text-theme-primary">Social Media Profiles</h3>
              <button
                @click="cancelSocialMediaEdit"
                class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
              >
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- Form -->
            <div class="p-4 space-y-4">
              <!-- Facebook -->
              <div>
                <label class="flex items-center gap-2 text-sm font-medium text-theme-primary mb-2">
                  <svg class="w-5 h-5 text-[#1877f2]" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                  Facebook
                </label>
                <input
                  v-model="editFacebookUrl"
                  type="url"
                  placeholder="https://facebook.com/username"
                  class="w-full px-4 py-2.5 bg-theme-tertiary border border-theme rounded-xl text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-[#1877f2] transition-colors"
                />
                <p class="text-xs text-theme-muted mt-1">Enter the full Facebook profile URL</p>
              </div>

              <!-- Instagram -->
              <div>
                <label class="flex items-center gap-2 text-sm font-medium text-theme-primary mb-2">
                  <svg class="w-5 h-5 text-[#e6683c]" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                  Instagram
                </label>
                <input
                  v-model="editInstagramUrl"
                  type="url"
                  placeholder="https://instagram.com/username"
                  class="w-full px-4 py-2.5 bg-theme-tertiary border border-theme rounded-xl text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-[#e6683c] transition-colors"
                />
                <p class="text-xs text-theme-muted mt-1">Enter the full Instagram profile URL</p>
              </div>

              <!-- Info about photos -->
              <div class="p-3 bg-blue-500/10 rounded-xl">
                <p class="text-xs text-blue-400">
                  <strong>Tip:</strong> You can download profile pictures from these profiles and upload them manually in the Photos section.
                </p>
              </div>
            </div>

            <!-- Actions -->
            <div class="p-4 border-t border-theme flex gap-3 justify-end">
              <button
                @click="cancelSocialMediaEdit"
                class="px-4 py-2 text-sm font-medium text-theme-secondary hover:text-theme-primary transition-colors"
              >
                Cancel
              </button>
              <button
                @click="saveSocialMedia"
                :disabled="isSavingSocial"
                class="px-4 py-2 text-sm font-medium bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-90 disabled:opacity-50 transition-all"
              >
                {{ isSavingSocial ? 'Saving...' : 'Save' }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
/* Personal details grid */
.detail-grid {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  overflow: hidden;
}

.detail-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-color);
}

.detail-row:last-child {
  border-bottom: none;
}

.detail-label {
  font-size: 12px;
  color: var(--text-muted);
  flex-shrink: 0;
  margin-right: 12px;
}

.detail-value {
  font-size: 13px;
  color: var(--text-primary);
  text-align: right;
  word-break: break-word;
}

.detail-empty {
  color: var(--text-muted);
  font-style: italic;
  opacity: 0.6;
}

.detail-accent {
  color: var(--accent-bg);
  font-weight: 500;
}

/* Justified grid for photos */
.justified-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.justified-grid::after {
  content: '';
  flex-grow: 999999999;
}

.justified-grid-item {
  height: 120px;
  overflow: hidden;
  border-radius: 8px;
}

.justified-grid-item img {
  height: 100%;
  width: 100%;
  object-fit: cover;
}
</style>
