<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue'
import { personRepository } from '../../db/repositories/PersonRepository'
import { photoRepository } from '../../db/repositories/PhotoRepository'
import { tagRepository } from '../../db/repositories/TagRepository'
import { lifeEventRepository } from '../../db/repositories/LifeEventRepository'
import { geocodingService, type GeocodedLocation } from '../../services/geocodingService'
import type { Person, LifeEvent, LifeEventType } from '../../types'
import { getDisplayName } from '../../types'
import { syncPersonToLifeEvents } from '../../services/lifeEventSync'
import BioWizardModal from './BioWizardModal.vue'

const props = defineProps<{
  show: boolean
  person: Person | null
}>()

const emit = defineEmits<{
  close: []
  saved: [person: Person]
}>()

const isSaving = ref(false)

// Profile picture state
const profilePicUrl = ref<string | null>(null)
const isUploadingPhoto = ref(false)
const photoFileInput = ref<HTMLInputElement | null>(null)

// Form data
const form = reactive({
  firstName: '',
  lastName: '',
  nickname: '',
  gender: '' as 'male' | 'female' | '',
  birthDate: '',
  deathDate: '',
  birthPlace: '',
  residenceLocation: '',
  residenceLat: undefined as number | undefined,
  residenceLng: undefined as number | undefined,
  bio: '',
  facebookUrl: '',
  instagramUrl: ''
})

// Bio Wizard state
const showBioWizard = ref(false)

function handleBioGenerated(bio: string) {
  if (form.bio.trim()) {
    form.bio = form.bio.trim() + '\n\n' + bio
  } else {
    form.bio = bio
  }
  showBioWizard.value = false
}

// Location search state
const locationSuggestions = ref<GeocodedLocation[]>([])
const isSearchingLocation = ref(false)
const showLocationSuggestions = ref(false)
let locationSearchTimeout: ReturnType<typeof setTimeout> | null = null

// Birth place search state
const birthPlaceSuggestions = ref<GeocodedLocation[]>([])
const isSearchingBirthPlace = ref(false)
const showBirthPlaceSuggestions = ref(false)
let birthPlaceSearchTimeout: ReturnType<typeof setTimeout> | null = null

// Watch for person changes and load data
watch(() => props.person, (newPerson) => {
  if (newPerson) {
    form.firstName = newPerson.firstName || ''
    form.lastName = newPerson.lastName || ''
    form.nickname = newPerson.nickname || ''
    form.gender = newPerson.gender || ''
    form.birthDate = newPerson.birthDate || ''
    form.deathDate = newPerson.deathDate || ''
    form.birthPlace = newPerson.birthPlace || ''
    form.residenceLocation = newPerson.residenceLocation || ''
    form.residenceLat = newPerson.residenceLat
    form.residenceLng = newPerson.residenceLng
    form.bio = newPerson.bio || ''
    form.facebookUrl = newPerson.facebookUrl || ''
    form.instagramUrl = newPerson.instagramUrl || ''
  }
}, { immediate: true })

// Reset when modal opens
watch(() => props.show, async (isOpen) => {
  if (isOpen && props.person) {
    // Reset form to person data
    form.firstName = props.person.firstName || ''
    form.lastName = props.person.lastName || ''
    form.nickname = props.person.nickname || ''
    form.gender = props.person.gender || ''
    form.birthDate = props.person.birthDate || ''
    form.deathDate = props.person.deathDate || ''
    form.birthPlace = props.person.birthPlace || ''
    form.residenceLocation = props.person.residenceLocation || ''
    form.residenceLat = props.person.residenceLat
    form.residenceLng = props.person.residenceLng
    form.bio = props.person.bio || ''
    form.facebookUrl = props.person.facebookUrl || ''
    form.instagramUrl = props.person.instagramUrl || ''

    // Clear search states
    locationSuggestions.value = []
    showLocationSuggestions.value = false
    birthPlaceSuggestions.value = []
    showBirthPlaceSuggestions.value = false

    // Load profile picture and life events
    await loadProfilePicture()
    await loadLifeEvents()
    resetLifeEventForm()
  } else {
    // Clean up profile picture URL when closing
    if (profilePicUrl.value) {
      URL.revokeObjectURL(profilePicUrl.value)
      profilePicUrl.value = null
    }
  }
})

// Load profile picture from tag
async function loadProfilePicture() {
  if (profilePicUrl.value) {
    URL.revokeObjectURL(profilePicUrl.value)
    profilePicUrl.value = null
  }

  if (!props.person?.profilePictureTagId) return

  try {
    const tag = await tagRepository.getById(props.person.profilePictureTagId)
    if (tag?.croppedFaceBlob) {
      profilePicUrl.value = URL.createObjectURL(tag.croppedFaceBlob)
    }
  } catch (error) {
    console.error('Failed to load profile picture:', error)
  }
}

// Handle photo file selection
async function handlePhotoSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !props.person?.id) return

  isUploadingPhoto.value = true

  try {
    // Create thumbnail from the image
    const thumbnailBlob = await createThumbnail(file, 200)

    // Create photo record
    const photoId = await photoRepository.create({
      blob: file,
      thumbnailBlob,
      mimeType: file.type,
      description: 'Profilna slika'
    })

    // Create tag for this person with the photo
    const tagId = await tagRepository.create({
      photoId,
      personId: props.person.id,
      x: 0.5,
      y: 0.5,
      width: 1,
      height: 1,
      croppedFaceBlob: thumbnailBlob
    })

    // Update person with new profile picture
    await personRepository.update(props.person.id, {
      profilePictureTagId: tagId
    })

    // Load the new profile picture
    profilePicUrl.value = URL.createObjectURL(thumbnailBlob)
  } catch (error) {
    console.error('Failed to upload photo:', error)
    alert('Greška pri upload-u slike. Pokušajte ponovo.')
  } finally {
    isUploadingPhoto.value = false
    // Reset file input
    if (input) input.value = ''
  }
}

// Remove profile picture
async function removeProfilePicture() {
  if (!props.person?.id) return

  try {
    await personRepository.update(props.person.id, {
      profilePictureTagId: undefined
    })

    if (profilePicUrl.value) {
      URL.revokeObjectURL(profilePicUrl.value)
      profilePicUrl.value = null
    }
  } catch (error) {
    console.error('Failed to remove profile picture:', error)
  }
}

// Create thumbnail from image file
async function createThumbnail(file: File, maxSize: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let width = img.width
      let height = img.height

      // Calculate new dimensions maintaining aspect ratio
      if (width > height) {
        if (width > maxSize) {
          height = Math.round((height * maxSize) / width)
          width = maxSize
        }
      } else {
        if (height > maxSize) {
          width = Math.round((width * maxSize) / height)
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
        0.85
      )
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

const canSave = computed(() => {
  return form.firstName.trim().length > 0 &&
         form.lastName.trim().length > 0 &&
         (form.gender === 'male' || form.gender === 'female')
})

// Location search (residence)
const searchLocation = (query: string) => {
  if (locationSearchTimeout) {
    clearTimeout(locationSearchTimeout)
  }

  // Clear lat/lng when typing (will be set when selecting)
  form.residenceLat = undefined
  form.residenceLng = undefined

  if (!query || query.trim().length < 2) {
    locationSuggestions.value = []
    showLocationSuggestions.value = false
    return
  }

  locationSearchTimeout = setTimeout(async () => {
    isSearchingLocation.value = true
    try {
      const results = await geocodingService.search(query, 5)
      locationSuggestions.value = results
      showLocationSuggestions.value = results.length > 0
    } catch (error) {
      console.error('Location search error:', error)
      locationSuggestions.value = []
    } finally {
      isSearchingLocation.value = false
    }
  }, 500)
}

const selectLocation = (location: GeocodedLocation) => {
  form.residenceLocation = location.displayName
  form.residenceLat = location.lat
  form.residenceLng = location.lng
  showLocationSuggestions.value = false
  locationSuggestions.value = []
}

// Birth place search
const searchBirthPlace = (query: string) => {
  if (birthPlaceSearchTimeout) {
    clearTimeout(birthPlaceSearchTimeout)
  }

  if (!query || query.trim().length < 2) {
    birthPlaceSuggestions.value = []
    showBirthPlaceSuggestions.value = false
    return
  }

  birthPlaceSearchTimeout = setTimeout(async () => {
    isSearchingBirthPlace.value = true
    try {
      const results = await geocodingService.search(query, 5)
      birthPlaceSuggestions.value = results
      showBirthPlaceSuggestions.value = results.length > 0
    } catch (error) {
      console.error('Birth place search error:', error)
      birthPlaceSuggestions.value = []
    } finally {
      isSearchingBirthPlace.value = false
    }
  }, 500)
}

const selectBirthPlace = (location: GeocodedLocation) => {
  form.birthPlace = location.displayName
  showBirthPlaceSuggestions.value = false
  birthPlaceSuggestions.value = []
}

const hideDropdown = (setter: (val: boolean) => void) => {
  setTimeout(() => setter(false), 200)
}

// Life Events state
const lifeEvents = ref<LifeEvent[]>([])
const showAddLifeEvent = ref(false)
const isAddingLifeEvent = ref(false)
const newLifeEvent = ref({
  type: 'residence' as LifeEventType,
  location: '',
  yearStart: new Date().getFullYear(),
  yearEnd: undefined as number | undefined,
  description: '',
})

const lifeEventTypeOptions: { value: LifeEventType; label: string; icon: string }[] = [
  { value: 'birth', label: 'Rođenje', icon: '👶' },
  { value: 'school', label: 'Obrazovanje', icon: '🎓' },
  { value: 'work', label: 'Posao', icon: '💼' },
  { value: 'marriage', label: 'Brak', icon: '💒' },
  { value: 'residence', label: 'Prebivalište', icon: '🏠' },
  { value: 'military', label: 'Vojska', icon: '🎖️' },
  { value: 'death', label: 'Smrt', icon: '🕊️' },
  { value: 'other', label: 'Ostalo', icon: '📍' },
]

const loadLifeEvents = async () => {
  if (!props.person?.id) return
  lifeEvents.value = await lifeEventRepository.getByPersonId(props.person.id)
}

const addLifeEvent = async () => {
  if (!props.person?.id || !newLifeEvent.value.location.trim() || isAddingLifeEvent.value) return
  isAddingLifeEvent.value = true

  try {
    let lat: number | undefined
    let lng: number | undefined
    const geocoded = await geocodingService.geocode(newLifeEvent.value.location.trim())
    if (geocoded) {
      lat = geocoded.lat
      lng = geocoded.lng
    }

    await lifeEventRepository.create({
      personId: props.person.id,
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
  return lifeEventTypeOptions.find(o => o.value === type)?.icon || '📍'
}

// Save
const savePerson = async () => {
  if (isSaving.value || !props.person?.id) return
  isSaving.value = true

  try {
    // Get current person data to preserve fields we're not editing
    const currentPerson = await personRepository.getById(props.person.id)
    if (!currentPerson) {
      throw new Error('Person not found')
    }

    // Update person with form data
    const updatedPerson: Person = {
      ...currentPerson,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      nickname: form.nickname.trim() || undefined,
      gender: form.gender as 'male' | 'female',
      birthDate: form.birthDate || undefined,
      deathDate: form.deathDate || undefined,
      birthPlace: form.birthPlace.trim() || undefined,
      residenceLocation: form.residenceLocation.trim() || undefined,
      residenceLat: form.residenceLat,
      residenceLng: form.residenceLng,
      bio: form.bio.trim(),
      facebookUrl: form.facebookUrl.trim() || undefined,
      instagramUrl: form.instagramUrl.trim() || undefined
    }

    await personRepository.update(props.person.id, updatedPerson)

    // Auto-sync person details to life events (birth, death, residence)
    await syncPersonToLifeEvents(props.person.id).catch(err =>
      console.error('[lifeEventSync] Failed:', err)
    )

    emit('saved', updatedPerson)
  } catch (error) {
    console.error('Failed to save person:', error)
    alert('Greška pri čuvanju. Pokušajte ponovo.')
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="show && person"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        @click.self="emit('close')"
      >
        <div class="modal-container">
          <!-- Header with profile picture -->
          <div class="modal-header">
            <!-- Profile picture -->
            <div class="profile-pic-container">
              <input
                ref="photoFileInput"
                type="file"
                accept="image/*"
                class="hidden"
                @change="handlePhotoSelect"
              />
              <button
                class="profile-pic-btn"
                :class="{ 'has-image': profilePicUrl }"
                @click="photoFileInput?.click()"
                :disabled="isUploadingPhoto"
                title="Promeni profilnu sliku"
              >
                <img
                  v-if="profilePicUrl"
                  :src="profilePicUrl"
                  alt="Profile"
                  class="profile-pic-image"
                />
                <div v-else class="profile-pic-placeholder" :class="person.gender || 'unknown'">
                  {{ person.firstName?.charAt(0) || '?' }}
                </div>
                <div class="profile-pic-overlay">
                  <svg v-if="isUploadingPhoto" class="animate-spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                    <path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"/>
                  </svg>
                  <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                    <circle cx="12" cy="13" r="4"/>
                  </svg>
                </div>
              </button>
              <button
                v-if="profilePicUrl"
                class="remove-pic-btn"
                @click="removeProfilePicture"
                title="Ukloni sliku"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>

            <div class="header-content">
              <h2>Izmeni osobu</h2>
              <p class="header-subtitle">{{ getDisplayName(person) }}</p>
            </div>
            <button
              @click="emit('close')"
              class="close-btn"
              title="Zatvori"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Body -->
          <div class="modal-body">
            <!-- Basic Info Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                <span>Osnovni podaci</span>
              </div>

              <div class="form-row">
                <div class="form-field">
                  <label>Ime <span class="required">*</span></label>
                  <input
                    v-model="form.firstName"
                    type="text"
                    placeholder="Unesite ime"
                  />
                </div>
                <div class="form-field">
                  <label>Prezime <span class="required">*</span></label>
                  <input
                    v-model="form.lastName"
                    type="text"
                    placeholder="Unesite prezime"
                  />
                </div>
              </div>

              <div class="form-row">
                <div class="form-field">
                  <label>Nadimak</label>
                  <input
                    v-model="form.nickname"
                    type="text"
                    placeholder="Opciono"
                  />
                </div>
                <div class="form-field">
                  <label>Pol <span class="required">*</span></label>
                  <div class="gender-selector">
                    <button
                      type="button"
                      :class="['gender-btn', { active: form.gender === 'male' }]"
                      @click="form.gender = 'male'"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="7" r="4"/>
                        <path d="M5.5 21v-2a6.5 6.5 0 0 1 13 0v2"/>
                      </svg>
                      Muško
                    </button>
                    <button
                      type="button"
                      :class="['gender-btn female', { active: form.gender === 'female' }]"
                      @click="form.gender = 'female'"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="7" r="4"/>
                        <path d="M5.5 21v-2a6.5 6.5 0 0 1 13 0v2"/>
                      </svg>
                      Žensko
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Dates Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                  <line x1="16" y1="2" x2="16" y2="6"/>
                  <line x1="8" y1="2" x2="8" y2="6"/>
                  <line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <span>Datumi</span>
              </div>

              <div class="form-row">
                <div class="form-field">
                  <label>Datum rođenja</label>
                  <input
                    v-model="form.birthDate"
                    type="date"
                  />
                </div>
                <div class="form-field">
                  <label>Datum smrti</label>
                  <input
                    v-model="form.deathDate"
                    type="date"
                  />
                </div>
              </div>
            </div>

            <!-- Locations Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                  <circle cx="12" cy="10" r="3"/>
                </svg>
                <span>Lokacije</span>
              </div>

              <div class="form-field location-field">
                <label>Mesto rođenja</label>
                <div class="search-input-wrapper">
                  <input
                    v-model="form.birthPlace"
                    type="text"
                    placeholder="npr. Niš, Srbija"
                    @input="searchBirthPlace(form.birthPlace)"
                    @focus="showBirthPlaceSuggestions = birthPlaceSuggestions.length > 0"
                    @blur="hideDropdown((v) => showBirthPlaceSuggestions = v)"
                  />
                  <div v-if="isSearchingBirthPlace" class="search-spinner">
                    <svg class="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                      <path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"/>
                    </svg>
                  </div>
                </div>
                <div v-if="showBirthPlaceSuggestions && birthPlaceSuggestions.length > 0" class="location-suggestions">
                  <div
                    v-for="loc in birthPlaceSuggestions"
                    :key="loc.displayName"
                    class="location-suggestion"
                    @mousedown="selectBirthPlace(loc)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                      <circle cx="12" cy="10" r="3"/>
                    </svg>
                    {{ loc.displayName }}
                  </div>
                </div>
              </div>

              <div class="form-field location-field">
                <label>Mesto stanovanja (za mapu)</label>
                <div class="search-input-wrapper">
                  <input
                    v-model="form.residenceLocation"
                    type="text"
                    placeholder="npr. Beograd, Srbija"
                    @input="searchLocation(form.residenceLocation)"
                    @focus="showLocationSuggestions = locationSuggestions.length > 0"
                    @blur="hideDropdown((v) => showLocationSuggestions = v)"
                  />
                  <div v-if="isSearchingLocation" class="search-spinner">
                    <svg class="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                      <path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"/>
                    </svg>
                  </div>
                </div>
                <div v-if="showLocationSuggestions && locationSuggestions.length > 0" class="location-suggestions">
                  <div
                    v-for="loc in locationSuggestions"
                    :key="loc.displayName"
                    class="location-suggestion"
                    @mousedown="selectLocation(loc)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                      <circle cx="12" cy="10" r="3"/>
                    </svg>
                    {{ loc.displayName }}
                  </div>
                </div>
                <p class="field-hint">Koristi se za prikaz na mapi porodice</p>
              </div>
            </div>

            <!-- Life Events / Životni put Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 3" />
                </svg>
                <span>Životni put</span>
                <span v-if="lifeEvents.length > 0" class="life-event-count">({{ lifeEvents.length }})</span>
                <button
                  v-if="!showAddLifeEvent"
                  class="add-life-event-btn"
                  @click="showAddLifeEvent = true"
                >
                  + Dodaj
                </button>
              </div>

              <!-- Add life event form -->
              <div v-if="showAddLifeEvent" class="life-event-form">
                <div class="form-row">
                  <div class="form-field">
                    <label>Tip</label>
                    <select v-model="newLifeEvent.type" class="le-select">
                      <option v-for="opt in lifeEventTypeOptions" :key="opt.value" :value="opt.value">
                        {{ opt.icon }} {{ opt.label }}
                      </option>
                    </select>
                  </div>
                  <div class="form-field">
                    <label>Lokacija</label>
                    <input v-model="newLifeEvent.location" type="text" placeholder="Npr. Beograd" />
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-field">
                    <label>Godina početka</label>
                    <input v-model.number="newLifeEvent.yearStart" type="number" min="1700" :max="new Date().getFullYear()" />
                  </div>
                  <div class="form-field">
                    <label>Godina kraja (opciono)</label>
                    <input v-model.number="newLifeEvent.yearEnd" type="number" min="1700" :max="new Date().getFullYear() + 1" placeholder="—" />
                  </div>
                </div>
                <div class="form-field">
                  <input v-model="newLifeEvent.description" type="text" placeholder="Opis (opciono)" />
                </div>
                <div class="le-form-actions">
                  <button
                    class="le-save-btn"
                    :disabled="!newLifeEvent.location.trim() || isAddingLifeEvent"
                    @click="addLifeEvent"
                  >
                    {{ isAddingLifeEvent ? 'Dodajem...' : 'Dodaj' }}
                  </button>
                  <button class="le-cancel-btn" @click="resetLifeEventForm">Otkaži</button>
                </div>
              </div>

              <!-- Life events list -->
              <div v-if="lifeEvents.length > 0" class="life-events-list">
                <div v-for="event in lifeEvents" :key="event.id" class="life-event-item">
                  <span class="le-icon">{{ getLifeEventIcon(event.type) }}</span>
                  <div class="le-content">
                    <div class="le-years">{{ event.yearStart }}{{ event.yearEnd ? `–${event.yearEnd}` : '' }}</div>
                    <div class="le-location">{{ event.title || event.location }}</div>
                    <div v-if="event.title || event.description" class="le-desc">
                      {{ [event.title ? event.location : null, event.description].filter(Boolean).join(' · ') }}
                    </div>
                  </div>
                  <button class="le-delete-btn" @click="deleteLifeEvent(event.id!)" title="Obriši">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                  </button>
                </div>
              </div>
              <p v-else-if="!showAddLifeEvent" class="le-empty">
                Životni put nije popunjen. Dodaj mesta gde je ova osoba živela.
              </p>
            </div>

            <!-- Biography Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 20h9"/>
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                </svg>
                <span>Biografija</span>
              </div>

              <!-- Bio Wizard button -->
              <button
                type="button"
                class="bio-wizard-btn"
                @click="showBioWizard = true"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                  <path d="M2 17l10 5 10-5"/>
                  <path d="M2 12l10 5 10-5"/>
                </svg>
                Bio Čarobnjak — odgovori na pitanja i napravi biografiju!
              </button>

              <div class="form-field">
                <textarea
                  v-model="form.bio"
                  rows="4"
                  placeholder="Napišite kratku biografiju ili zanimljivosti o ovoj osobi..."
                ></textarea>
              </div>
            </div>

            <!-- Bio Wizard Modal -->
            <BioWizardModal
              :show="showBioWizard"
              :person="{
                firstName: form.firstName,
                lastName: form.lastName,
                gender: form.gender || '',
                birthDate: form.birthDate,
                deathDate: form.deathDate,
                birthPlace: form.birthPlace,
              }"
              :existing-bio="form.bio"
              @close="showBioWizard = false"
              @bio-generated="handleBioGenerated"
            />

            <!-- Social Media Section -->
            <div class="form-section">
              <div class="section-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
                </svg>
                <span>Društvene mreže</span>
              </div>

              <div class="form-row">
                <div class="form-field">
                  <label>Facebook</label>
                  <input
                    v-model="form.facebookUrl"
                    type="url"
                    placeholder="https://facebook.com/..."
                  />
                </div>
                <div class="form-field">
                  <label>Instagram</label>
                  <input
                    v-model="form.instagramUrl"
                    type="url"
                    placeholder="https://instagram.com/..."
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="modal-footer">
            <button class="cancel-btn" @click="emit('close')">
              Otkaži
            </button>
            <button
              class="save-btn"
              :class="{ disabled: !canSave || isSaving }"
              :disabled="!canSave || isSaving"
              @click="savePerson"
            >
              <svg v-if="isSaving" class="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"/>
              </svg>
              <span v-else>Sačuvaj izmene</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-container {
  background: #ffffff;
  border-radius: 16px;
  width: 100%;
  max-width: 600px;
  max-height: 90vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
}

.modal-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  border-bottom: 1px solid #e2e8f0;
}

/* Profile picture in header */
.profile-pic-container {
  position: relative;
  flex-shrink: 0;
}

.profile-pic-btn {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  border: 3px solid #e2e8f0;
  overflow: hidden;
  cursor: pointer;
  position: relative;
  background: #f1f5f9;
  transition: all 0.2s;
}

.profile-pic-btn:hover {
  border-color: #3b82f6;
  transform: scale(1.05);
}

.profile-pic-btn.has-image {
  border-color: #10b981;
}

.profile-pic-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-pic-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 600;
  color: white;
}

.profile-pic-placeholder.male {
  background: linear-gradient(135deg, #3b82f6, #1d4ed8);
}

.profile-pic-placeholder.female {
  background: linear-gradient(135deg, #ec4899, #be185d);
}

.profile-pic-placeholder.unknown {
  background: linear-gradient(135deg, #94a3b8, #64748b);
}

.profile-pic-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s;
  color: white;
}

.profile-pic-btn:hover .profile-pic-overlay {
  opacity: 1;
}

.remove-pic-btn {
  position: absolute;
  top: -4px;
  right: -4px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid white;
  background: #ef4444;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  transition: all 0.2s;
}

.remove-pic-btn:hover {
  background: #dc2626;
  transform: scale(1.1);
}

.hidden {
  display: none;
}

.header-content {
  flex: 1;
}

.header-content h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #1e293b;
}

.header-subtitle {
  margin: 4px 0 0;
  font-size: 14px;
  color: #64748b;
}

.close-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #ffffff;
  border-radius: 10px;
  color: #64748b;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  transition: all 0.2s;
}

.close-btn:hover {
  color: #ef4444;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
}

.modal-body {
  padding: 24px;
  overflow-y: auto;
  flex: 1;
}

.form-section {
  margin-bottom: 24px;
}

.form-section:last-child {
  margin-bottom: 0;
}

.section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
  color: #475569;
}

.section-header svg {
  color: #94a3b8;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.form-field {
  margin-bottom: 16px;
}

.form-row .form-field {
  margin-bottom: 0;
}

.form-field label {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
}

.required {
  color: #ef4444;
}

/* Bio Wizard button */
.bio-wizard-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 16px;
  margin-bottom: 12px;
  border: 2px dashed #e2e8f0;
  border-radius: 10px;
  background: transparent;
  color: #64748b;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.bio-wizard-btn:hover {
  border-color: #3b82f6;
  color: #3b82f6;
  background: rgba(59, 130, 246, 0.05);
}

.bio-wizard-btn svg {
  flex-shrink: 0;
  color: #94a3b8;
  transition: color 0.2s;
}

.bio-wizard-btn:hover svg {
  color: #3b82f6;
}

.form-field input,
.form-field textarea {
  width: 100%;
  padding: 12px 14px;
  border: 2px solid #e2e8f0;
  border-radius: 10px;
  font-size: 14px;
  color: #1e293b;
  background: #ffffff;
  box-sizing: border-box;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.form-field input:focus,
.form-field textarea:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.form-field input::placeholder,
.form-field textarea::placeholder {
  color: #94a3b8;
}

.form-field textarea {
  resize: vertical;
  min-height: 100px;
}

.field-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: #94a3b8;
}

/* Gender selector */
.gender-selector {
  display: flex;
  gap: 8px;
}

.gender-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 12px;
  border: 2px solid #e2e8f0;
  border-radius: 10px;
  background: #ffffff;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s;
}

.gender-btn:hover {
  border-color: #3b82f6;
  color: #3b82f6;
}

.gender-btn.active {
  border-color: #3b82f6;
  background: #dbeafe;
  color: #1d4ed8;
}

.gender-btn.female:hover {
  border-color: #ec4899;
  color: #ec4899;
}

.gender-btn.female.active {
  border-color: #ec4899;
  background: #fce7f3;
  color: #be185d;
}

/* Location field with autocomplete */
.location-field {
  position: relative;
}

.search-input-wrapper {
  position: relative;
}

.search-spinner {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}

.location-suggestions {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  margin-top: 4px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  z-index: 10;
  max-height: 200px;
  overflow-y: auto;
}

.location-suggestion {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 13px;
  color: #334155;
  cursor: pointer;
  transition: background 0.15s;
}

.location-suggestion:hover {
  background: #f1f5f9;
}

.location-suggestion svg {
  color: #94a3b8;
  flex-shrink: 0;
}

/* Life Events */
.life-event-count {
  font-weight: 400;
  color: #94a3b8;
  font-size: 13px;
}

.add-life-event-btn {
  margin-left: auto;
  padding: 4px 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  background: transparent;
  color: #3b82f6;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.add-life-event-btn:hover {
  border-color: #3b82f6;
  background: rgba(59, 130, 246, 0.05);
}

.life-event-form {
  padding: 16px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #f8fafc;
  margin-bottom: 12px;
}

.le-select {
  width: 100%;
  padding: 12px 14px;
  border: 2px solid #e2e8f0;
  border-radius: 10px;
  font-size: 14px;
  color: #1e293b;
  background: #ffffff;
  box-sizing: border-box;
  transition: border-color 0.2s, box-shadow 0.2s;
  cursor: pointer;
}

.le-select:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.le-form-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.le-save-btn {
  padding: 8px 18px;
  border: none;
  border-radius: 8px;
  background: #3b82f6;
  color: white;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.le-save-btn:hover:not(:disabled) {
  background: #2563eb;
}

.le-save-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.le-cancel-btn {
  padding: 8px 14px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  font-size: 13px;
  cursor: pointer;
  transition: color 0.2s;
}

.le-cancel-btn:hover {
  color: #1e293b;
}

.life-events-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.life-event-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #ffffff;
  transition: border-color 0.2s;
}

.life-event-item:hover {
  border-color: #cbd5e1;
}

.le-icon {
  font-size: 18px;
  flex-shrink: 0;
}

.le-content {
  flex: 1;
  min-width: 0;
}

.le-years {
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.le-location {
  font-size: 14px;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.le-desc {
  font-size: 12px;
  color: #94a3b8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.le-delete-btn {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: #cbd5e1;
  border-radius: 6px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.2s;
}

.life-event-item:hover .le-delete-btn {
  opacity: 1;
}

.le-delete-btn:hover {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
}

.le-empty {
  font-size: 13px;
  color: #94a3b8;
  font-style: italic;
  margin: 0;
}

/* Footer */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
}

.cancel-btn {
  padding: 10px 20px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.cancel-btn:hover {
  background: #f1f5f9;
  color: #334155;
}

.save-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 24px;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  min-width: 140px;
}

.save-btn:hover:not(.disabled) {
  box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4);
}

.save-btn.disabled {
  background: #cbd5e1;
  cursor: not-allowed;
}

/* Animation */
@keyframes spin {
  to { transform: rotate(360deg); }
}

.animate-spin {
  animation: spin 1s linear infinite;
}

/* Transitions */
.modal-enter-active,
.modal-leave-active {
  transition: all 0.3s ease;
}

.modal-enter-active .modal-container,
.modal-leave-active .modal-container {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-container {
  transform: scale(0.95) translateY(10px);
  opacity: 0;
}

.modal-leave-to .modal-container {
  transform: scale(0.98);
  opacity: 0;
}

/* Dark mode */
@media (prefers-color-scheme: dark) {
  .modal-container {
    background: #1e293b;
  }

  .modal-header {
    background: linear-gradient(135deg, #1e293b 0%, #334155 100%);
    border-color: #475569;
  }

  .profile-pic-btn {
    border-color: #475569;
    background: #334155;
  }

  .profile-pic-btn:hover {
    border-color: #60a5fa;
  }

  .profile-pic-btn.has-image {
    border-color: #10b981;
  }

  .remove-pic-btn {
    border-color: #1e293b;
  }

  .header-content h2 {
    color: #f1f5f9;
  }

  .header-subtitle {
    color: #94a3b8;
  }

  .close-btn {
    background: #334155;
    color: #94a3b8;
  }

  .close-btn:hover {
    color: #f87171;
  }

  .section-header {
    color: #cbd5e1;
  }

  .form-field label {
    color: #94a3b8;
  }

  .form-field input,
  .form-field textarea {
    background: #334155;
    border-color: #475569;
    color: #f1f5f9;
  }

  .form-field input:focus,
  .form-field textarea:focus {
    border-color: #3b82f6;
  }

  .bio-wizard-btn {
    border-color: #475569;
    color: #94a3b8;
  }

  .bio-wizard-btn:hover {
    border-color: #60a5fa;
    color: #60a5fa;
    background: rgba(96, 165, 250, 0.1);
  }

  .bio-wizard-btn svg {
    color: #64748b;
  }

  .bio-wizard-btn:hover svg {
    color: #60a5fa;
  }

  .gender-btn {
    background: #334155;
    border-color: #475569;
    color: #94a3b8;
  }

  .gender-btn:hover {
    border-color: #60a5fa;
    color: #60a5fa;
  }

  .gender-btn.active {
    background: #1e3a5f;
    border-color: #3b82f6;
    color: #60a5fa;
  }

  .gender-btn.female:hover {
    border-color: #f472b6;
    color: #f472b6;
  }

  .gender-btn.female.active {
    background: #4a1d42;
    border-color: #ec4899;
    color: #f472b6;
  }

  .location-suggestions {
    background: #334155;
    border-color: #475569;
  }

  .location-suggestion {
    color: #e2e8f0;
  }

  .location-suggestion:hover {
    background: #475569;
  }

  .add-life-event-btn {
    border-color: #475569;
    color: #60a5fa;
  }

  .add-life-event-btn:hover {
    border-color: #60a5fa;
    background: rgba(96, 165, 250, 0.1);
  }

  .life-event-form {
    background: #1e293b;
    border-color: #475569;
  }

  .le-select {
    background: #334155;
    border-color: #475569;
    color: #f1f5f9;
  }

  .le-select:focus {
    border-color: #3b82f6;
  }

  .life-event-item {
    background: #334155;
    border-color: #475569;
  }

  .life-event-item:hover {
    border-color: #64748b;
  }

  .le-location {
    color: #f1f5f9;
  }

  .le-years {
    color: #94a3b8;
  }

  .le-delete-btn {
    color: #64748b;
  }

  .le-cancel-btn:hover {
    color: #f1f5f9;
  }

  .modal-footer {
    background: #0f172a;
    border-color: #475569;
  }

  .cancel-btn {
    background: #334155;
    border-color: #475569;
    color: #94a3b8;
  }

  .cancel-btn:hover {
    background: #475569;
    color: #f1f5f9;
  }
}

/* Responsive */
@media (max-width: 600px) {
  .modal-container {
    max-height: 95vh;
    border-radius: 16px 16px 0 0;
  }

  .form-row {
    grid-template-columns: 1fr;
  }

  .modal-footer {
    flex-direction: column;
  }

  .cancel-btn,
  .save-btn {
    width: 100%;
  }
}
</style>
