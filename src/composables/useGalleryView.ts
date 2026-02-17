import { ref, computed } from 'vue'
import type { Photo, Person, Tag } from '../types'
import { db } from '../db/index'
import { buildTimelineFromPhotos, type TimelinePeriod, type PhotoWithMeta } from '../utils/galleryUtils'

// Singleton state
const isGalleryViewActive = ref(false)
const isLoadingPhotos = ref(false)
const familyPhotos = ref<PhotoWithMeta[]>([])
const timelineData = ref<TimelinePeriod[]>([])
const visibleRange = ref({ start: 0, end: 20 })
const selectedPhoto = ref<PhotoWithMeta | null>(null)
const selectedPhotoIndex = ref<number>(-1)

// Blob URL cache for cleanup
const thumbnailUrlCache = new Map<number, string>()
const mediumUrlCache = new Map<number, string>()

/**
 * Load all photos for a family
 * Flow: familyId → persons with familyId → tags for persons → unique photoIds → photos sorted by dateTaken
 */
async function loadFamilyPhotos(familyId: number | null): Promise<void> {
  if (!familyId) {
    familyPhotos.value = []
    timelineData.value = []
    return
  }

  isLoadingPhotos.value = true

  try {
    // 1. Get all persons in this family
    const persons = await db.persons
      .where('familyId')
      .equals(familyId)
      .toArray()

    if (persons.length === 0) {
      familyPhotos.value = []
      timelineData.value = []
      return
    }

    const personIds = persons.filter(p => p.id).map(p => p.id!)
    const personMap = new Map<number, Person>()
    persons.forEach(p => {
      if (p.id) personMap.set(p.id, p)
    })

    // 2. Get all tags for these persons
    const allTags: Tag[] = []
    for (const personId of personIds) {
      const tags = await db.tags.where('personId').equals(personId).toArray()
      allTags.push(...tags)
    }

    if (allTags.length === 0) {
      familyPhotos.value = []
      timelineData.value = []
      return
    }

    // 3. Get unique photo IDs (photos that have at least one family member tagged)
    const uniquePhotoIds = [...new Set(allTags.map(t => t.photoId))]

    // 4. Load photos
    const photos = await db.photos.where('id').anyOf(uniquePhotoIds).toArray()

    // 5. Load ALL tags for these photos (not just family member tags)
    const allPhotoTags: Tag[] = []
    for (const photoId of uniquePhotoIds) {
      const tags = await db.tags.where('photoId').equals(photoId).toArray()
      allPhotoTags.push(...tags)
    }

    // 6. Get all unique person IDs from all tags and load them
    const allPersonIds = [...new Set(allPhotoTags.map(t => t.personId))]
    const allPersonsMap = new Map<number, Person>()

    // Add family members we already have
    personMap.forEach((person, id) => allPersonsMap.set(id, person))

    // Load any additional persons not in the family
    for (const personId of allPersonIds) {
      if (!allPersonsMap.has(personId)) {
        const person = await db.persons.get(personId)
        if (person) {
          allPersonsMap.set(personId, person)
        }
      }
    }

    // 7. Build photo metadata with ALL tagged persons
    const photosWithMeta: PhotoWithMeta[] = photos.map(photo => {
      // Find ALL tags for this photo
      const photoTags = allPhotoTags.filter(t => t.photoId === photo.id)
      const taggedPersons = photoTags
        .map(tag => {
          const person = allPersonsMap.get(tag.personId)
          return person ? { person, tag } : null
        })
        .filter((tp): tp is { person: Person; tag: Tag } => tp !== null)

      // Calculate sortable date (use January 1 midnight for undated photos - sorts to end)
      let sortableDate: number
      if (photo.dateTaken) {
        sortableDate = new Date(photo.dateTaken).getTime()
      } else {
        sortableDate = Number.MAX_SAFE_INTEGER // Undated photos go to the end
      }

      // Format display date
      let displayDate = 'Unknown Date'
      if (photo.dateTaken) {
        const d = new Date(photo.dateTaken)
        const prefix = photo.dateApproximate ? '~' : ''
        if (photo.yearOnly) {
          displayDate = `${prefix}${d.getFullYear()}`
        } else {
          displayDate = `${prefix}${d.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
          })}`
        }
      }

      return {
        photo,
        taggedPersons,
        sortableDate,
        displayDate
      }
    })

    // 8. Sort by date (oldest first for timeline)
    photosWithMeta.sort((a, b) => a.sortableDate - b.sortableDate)

    familyPhotos.value = photosWithMeta

    // 9. Build timeline data
    timelineData.value = buildTimelineFromPhotos(photosWithMeta)

  } finally {
    isLoadingPhotos.value = false
  }
}

/**
 * Get or create blob URL for a photo thumbnail (low-res, for blur placeholder)
 */
function getPhotoThumbnailUrl(photo: Photo): string {
  if (!photo.id) return ''

  const cached = thumbnailUrlCache.get(photo.id)
  if (cached) return cached

  const blob = photo.thumbnailBlob || photo.imageBlob
  const url = URL.createObjectURL(blob)
  thumbnailUrlCache.set(photo.id, url)
  return url
}

/**
 * Get or create blob URL for medium-res photo (for grid display)
 */
function getPhotoMediumUrl(photo: Photo): string {
  if (!photo.id) return ''

  const cached = mediumUrlCache.get(photo.id)
  if (cached) return cached

  // Use full image for better quality in grid
  const url = URL.createObjectURL(photo.imageBlob)
  mediumUrlCache.set(photo.id, url)
  return url
}

/**
 * Get blob URL for full-size photo
 */
function getPhotoFullUrl(photo: Photo): string {
  // Check if already cached in medium cache (same blob)
  if (photo.id && mediumUrlCache.has(photo.id)) {
    return mediumUrlCache.get(photo.id)!
  }
  return URL.createObjectURL(photo.imageBlob)
}

/**
 * Cleanup blob URLs to prevent memory leaks
 */
function cleanupBlobUrls(): void {
  for (const url of thumbnailUrlCache.values()) {
    URL.revokeObjectURL(url)
  }
  thumbnailUrlCache.clear()

  for (const url of mediumUrlCache.values()) {
    URL.revokeObjectURL(url)
  }
  mediumUrlCache.clear()
}

/**
 * Activate gallery view
 */
function activateGalleryView(): void {
  isGalleryViewActive.value = true
}

/**
 * Deactivate gallery view and cleanup
 */
function deactivateGalleryView(): void {
  isGalleryViewActive.value = false
  cleanupBlobUrls()
  selectedPhoto.value = null
  selectedPhotoIndex.value = -1
}

/**
 * Toggle gallery view
 */
function toggleGalleryView(): void {
  if (isGalleryViewActive.value) {
    deactivateGalleryView()
  } else {
    activateGalleryView()
  }
}

/**
 * Select a photo to view in modal
 */
function selectPhoto(photoMeta: PhotoWithMeta, index: number): void {
  selectedPhoto.value = photoMeta
  selectedPhotoIndex.value = index
}

/**
 * Close the photo modal
 */
function closePhotoModal(): void {
  selectedPhoto.value = null
  selectedPhotoIndex.value = -1
}

/**
 * Navigate to next photo
 */
function nextPhoto(): void {
  if (selectedPhotoIndex.value < familyPhotos.value.length - 1) {
    selectedPhotoIndex.value++
    selectedPhoto.value = familyPhotos.value[selectedPhotoIndex.value]
  }
}

/**
 * Navigate to previous photo
 */
function prevPhoto(): void {
  if (selectedPhotoIndex.value > 0) {
    selectedPhotoIndex.value--
    selectedPhoto.value = familyPhotos.value[selectedPhotoIndex.value]
  }
}

/**
 * Update visible range (for virtual scrolling sync with timeline)
 */
function updateVisibleRange(start: number, end: number): void {
  visibleRange.value = { start, end }
}

/**
 * Update a photo in the list after editing (e.g., date change)
 */
function updatePhotoInList(
  photoId: number,
  updates: { dateTaken?: string | null; dateApproximate?: boolean; yearOnly?: boolean }
): void {
  const index = familyPhotos.value.findIndex(p => p.photo.id === photoId)
  if (index === -1) return

  const photoMeta = familyPhotos.value[index]

  // Update the photo object
  if (updates.dateTaken !== undefined) {
    // Convert null to undefined to match Photo type
    photoMeta.photo.dateTaken = updates.dateTaken ?? undefined
  }
  if (updates.dateApproximate !== undefined) {
    photoMeta.photo.dateApproximate = updates.dateApproximate
  }
  if (updates.yearOnly !== undefined) {
    photoMeta.photo.yearOnly = updates.yearOnly
  }

  // Recalculate sortable date
  if (photoMeta.photo.dateTaken) {
    photoMeta.sortableDate = new Date(photoMeta.photo.dateTaken).getTime()
  } else {
    photoMeta.sortableDate = Number.MAX_SAFE_INTEGER
  }

  // Recalculate display date
  if (photoMeta.photo.dateTaken) {
    const d = new Date(photoMeta.photo.dateTaken)
    const prefix = photoMeta.photo.dateApproximate ? '~' : ''
    if (photoMeta.photo.yearOnly) {
      photoMeta.displayDate = `${prefix}${d.getFullYear()}`
    } else {
      photoMeta.displayDate = `${prefix}${d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })}`
    }
  } else {
    photoMeta.displayDate = 'Unknown Date'
  }

  // Update in array (trigger reactivity)
  familyPhotos.value[index] = { ...photoMeta }

  // Update selectedPhoto if it's the same photo
  if (selectedPhoto.value && selectedPhoto.value.photo.id === photoId) {
    selectedPhoto.value = familyPhotos.value[index]
  }

  // Resort the array by date and rebuild timeline
  familyPhotos.value.sort((a, b) => a.sortableDate - b.sortableDate)
  timelineData.value = buildTimelineFromPhotos(familyPhotos.value)

  // Update selectedPhotoIndex after resort
  if (selectedPhoto.value) {
    selectedPhotoIndex.value = familyPhotos.value.findIndex(
      p => p.photo.id === selectedPhoto.value!.photo.id
    )
  }
}

/**
 * Get timeline period for current visible range
 */
const currentTimelinePeriod = computed(() => {
  if (timelineData.value.length === 0) return null
  const midIndex = Math.floor((visibleRange.value.start + visibleRange.value.end) / 2)
  return timelineData.value.find(
    period => midIndex >= period.startIndex && midIndex <= period.endIndex
  )
})

/**
 * Check if we can navigate to next/prev photos
 */
const canGoNext = computed(() => selectedPhotoIndex.value < familyPhotos.value.length - 1)
const canGoPrev = computed(() => selectedPhotoIndex.value > 0)

export function useGalleryView() {
  return {
    // State
    isGalleryViewActive,
    isLoadingPhotos,
    familyPhotos,
    timelineData,
    visibleRange,
    selectedPhoto,
    selectedPhotoIndex,
    currentTimelinePeriod,
    canGoNext,
    canGoPrev,

    // Methods
    loadFamilyPhotos,
    getPhotoThumbnailUrl,
    getPhotoMediumUrl,
    getPhotoFullUrl,
    cleanupBlobUrls,
    activateGalleryView,
    deactivateGalleryView,
    toggleGalleryView,
    selectPhoto,
    closePhotoModal,
    nextPhoto,
    prevPhoto,
    updateVisibleRange,
    updatePhotoInList
  }
}
