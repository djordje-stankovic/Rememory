<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import { familyRepository } from '../../db/repositories/FamilyRepository'
import { geocodingService, type GeocodedLocation } from '../../services/geocodingService'
import { syncPersonToLifeEvents } from '../../services/lifeEventSync'
import type { Person, RelationshipType, Family } from '../../types'
import { relationshipLabels, getDisplayName } from '../../types'

const emit = defineEmits<{
  close: []
  saved: [personId: number]
}>()

// Wizard state - now 3 steps
const currentStep = ref(1)
const totalSteps = 3
const isSaving = ref(false)

// Form data
const form = reactive({
  firstName: '',
  lastName: '',
  nickname: '',
  gender: '' as 'male' | 'female' | '',
  birthDate: '',
  birthDateUnknown: false,
  deathDate: '',
  deathDateUnknown: false,
  birthPlace: '',
  residenceLocation: '',
  residenceLat: undefined as number | undefined,
  residenceLng: undefined as number | undefined,
  familyId: undefined as number | undefined,
  bio: '',
})

// Family autocomplete state
const familySearch = ref('')
const familiesWithFounders = ref<Array<{ family: Family; founder: Person | null }>>([])
const showFamilyDropdown = ref(false)
const isCreatingNewFamily = ref(false)
const newFamilyBirthPlace = ref('')

// Location search state
const locationSuggestions = ref<GeocodedLocation[]>([])
const isSearchingLocation = ref(false)
const showLocationSuggestions = ref(false)
let locationSearchTimeout: ReturnType<typeof setTimeout> | null = null

// Relationships state - improved for parent selection
const allPersons = ref<Person[]>([])
const allRelationships = ref<{ personId1: number; personId2: number; type: string }[]>([])

// Parent selection (for "child of" relationship)
const selectedFather = ref<Person | null>(null)
const selectedMother = ref<Person | null>(null)
const fatherSearch = ref('')
const motherSearch = ref('')
const showFatherDropdown = ref(false)
const showMotherDropdown = ref(false)

// Spouse selection
const selectedSpouse = ref<Person | null>(null)
const spouseSearch = ref('')
const showSpouseDropdown = ref(false)

// Other relationships (godparents, friends, etc.)
const otherRelationships = ref<{ type: RelationshipType; person: Person }[]>([])
const newOtherRelationType = ref<RelationshipType | ''>('')
const otherPersonSearch = ref('')
const showOtherPersonDropdown = ref(false)

// Load data on mount
onMounted(async () => {
  allPersons.value = await personRepository.getAll()
  familiesWithFounders.value = await familyRepository.getAllWithFounders()
  allRelationships.value = await relationshipRepository.getAll()
})

// Helper: find spouse of a person
const findSpouseOf = (personId: number): Person | null => {
  // Find spouse relationships for this person
  const spouseRel = allRelationships.value.find(
    r => r.type === 'spouse' && (r.personId1 === personId || r.personId2 === personId)
  )
  if (!spouseRel) return null

  const spouseId = spouseRel.personId1 === personId ? spouseRel.personId2 : spouseRel.personId1
  return allPersons.value.find(p => p.id === spouseId) || null
}

// Computed: derive family from parents
const derivedFamilyId = computed(() => {
  // Prefer father's family, then mother's family
  if (selectedFather.value?.familyId) {
    return selectedFather.value.familyId
  }
  if (selectedMother.value?.familyId) {
    return selectedMother.value.familyId
  }
  return null
})

const derivedFamily = computed(() => {
  if (!derivedFamilyId.value) return null
  return familiesWithFounders.value.find(({ family }) => family.id === derivedFamilyId.value) || null
})

// Show family selection only if no family derived from parents
const needsFamilySelection = computed(() => {
  return !derivedFamilyId.value
})

const canProceed = computed(() => {
  if (currentStep.value === 1) {
    return (
      form.firstName.trim().length > 0 &&
      form.lastName.trim().length > 0 &&
      (form.gender === 'male' || form.gender === 'female')
    )
  }
  return true
})

// Filter persons for dropdowns
const filterPersons = (
  search: string,
  excludeIds: number[],
  genderFilter?: 'male' | 'female'
) => {
  if (!search.trim()) return []
  const searchLower = search.toLowerCase()
  return allPersons.value
    .filter((p) => getDisplayName(p).toLowerCase().includes(searchLower))
    .filter((p) => !excludeIds.includes(p.id!))
    // Include persons with matching gender OR no gender set (legacy data)
    .filter((p) => !genderFilter || !p.gender || p.gender === genderFilter)
    .slice(0, 8)
}

const filteredFathers = computed(() => {
  const excludeIds = [selectedMother.value?.id, selectedSpouse.value?.id].filter(Boolean) as number[]
  return filterPersons(fatherSearch.value, excludeIds, 'male')
})

const filteredMothers = computed(() => {
  const excludeIds = [selectedFather.value?.id, selectedSpouse.value?.id].filter(Boolean) as number[]
  return filterPersons(motherSearch.value, excludeIds, 'female')
})

const filteredSpouses = computed(() => {
  const excludeIds = [selectedFather.value?.id, selectedMother.value?.id].filter(Boolean) as number[]
  return filterPersons(spouseSearch.value, excludeIds)
})

const filteredOtherPersons = computed(() => {
  const excludeIds = [
    selectedFather.value?.id,
    selectedMother.value?.id,
    selectedSpouse.value?.id,
    ...otherRelationships.value.map(r => r.person.id)
  ].filter(Boolean) as number[]
  return filterPersons(otherPersonSearch.value, excludeIds)
})

const filteredFamilies = computed(() => {
  if (!familySearch.value.trim()) return familiesWithFounders.value
  const search = familySearch.value.toUpperCase()
  return familiesWithFounders.value.filter(({ family }) =>
    family.name.includes(search)
  )
})

const selectedFamily = computed(() => {
  if (!form.familyId) return null
  return familiesWithFounders.value.find(({ family }) => family.id === form.familyId)
})

const stepTitles = ['Basic Info', 'Dates & Places', 'Family & Relatives']

// Navigation
const nextStep = () => {
  if (currentStep.value < totalSteps && canProceed.value) {
    currentStep.value++
  }
}

const prevStep = () => {
  if (currentStep.value > 1) {
    currentStep.value--
  }
}

// Date reset handlers
const toggleBirthDateUnknown = () => {
  form.birthDateUnknown = !form.birthDateUnknown
  if (form.birthDateUnknown) {
    form.birthDate = ''
  }
}

const toggleDeathDateUnknown = () => {
  form.deathDateUnknown = !form.deathDateUnknown
  if (form.deathDateUnknown) {
    form.deathDate = ''
  }
}

// Parent selection
const selectFather = (person: Person) => {
  selectedFather.value = person
  fatherSearch.value = ''
  showFatherDropdown.value = false

  // Auto-populate mother from spouse if not already set
  if (!selectedMother.value && person.id) {
    const spouse = findSpouseOf(person.id)
    if (spouse && spouse.gender === 'female') {
      selectedMother.value = spouse
    }
  }
}

const clearFather = () => {
  selectedFather.value = null
  fatherSearch.value = ''
}

const selectMother = (person: Person) => {
  selectedMother.value = person
  motherSearch.value = ''
  showMotherDropdown.value = false

  // Auto-populate father from spouse if not already set
  if (!selectedFather.value && person.id) {
    const spouse = findSpouseOf(person.id)
    if (spouse && spouse.gender === 'male') {
      selectedFather.value = spouse
    }
  }
}

const clearMother = () => {
  selectedMother.value = null
  motherSearch.value = ''
}

// Spouse selection
const selectSpouse = (person: Person) => {
  selectedSpouse.value = person
  spouseSearch.value = ''
  showSpouseDropdown.value = false
}

const clearSpouse = () => {
  selectedSpouse.value = null
  spouseSearch.value = ''
}

// Other relationships
const addOtherRelationship = (person: Person) => {
  if (!newOtherRelationType.value) return
  otherRelationships.value.push({
    type: newOtherRelationType.value,
    person,
  })
  otherPersonSearch.value = ''
  newOtherRelationType.value = ''
  showOtherPersonDropdown.value = false
}

const removeOtherRelationship = (index: number) => {
  otherRelationships.value.splice(index, 1)
}

// Family selection (only when not derived from parents)
const selectFamily = (familyData: { family: Family; founder: Person | null }) => {
  form.familyId = familyData.family.id
  familySearch.value = familyData.family.name
  showFamilyDropdown.value = false
  isCreatingNewFamily.value = false
}

const clearFamily = () => {
  form.familyId = undefined
  familySearch.value = ''
  isCreatingNewFamily.value = false
}

const startCreateNewFamily = () => {
  isCreatingNewFamily.value = true
  showFamilyDropdown.value = false
}

const cancelCreateNewFamily = () => {
  isCreatingNewFamily.value = false
  newFamilyBirthPlace.value = ''
}

const getFamilyDisplayText = (familyData: { family: Family; founder: Person | null }) => {
  const { family, founder } = familyData
  let text = family.name
  if (founder) {
    text += ` (${getDisplayName(founder)}`
    if (family.birthPlace) {
      text += `, ${family.birthPlace}`
    }
    text += ')'
  } else if (family.founderName) {
    text += ` (${family.founderName}`
    if (family.birthPlace) {
      text += `, ${family.birthPlace}`
    }
    text += ')'
  } else if (family.birthPlace) {
    text += ` (${family.birthPlace})`
  }
  return text
}

// Location search
const searchLocation = (query: string) => {
  if (locationSearchTimeout) {
    clearTimeout(locationSearchTimeout)
  }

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

const hideDropdown = (setter: (val: boolean) => void) => {
  setTimeout(() => setter(false), 200)
}

// Save
const savePerson = async () => {
  if (isSaving.value) return
  isSaving.value = true

  try {
    // Determine final family ID
    let familyId = derivedFamilyId.value || form.familyId

    // Create new family if needed
    if (isCreatingNewFamily.value && familySearch.value.trim()) {
      const newFamilyName = familySearch.value.trim().toUpperCase()
      const newFamilyId = await familyRepository.create({
        name: newFamilyName,
        birthPlace: newFamilyBirthPlace.value.trim() || undefined,
      })
      familyId = newFamilyId
      familiesWithFounders.value = await familyRepository.getAllWithFounders()
    }

    // Create person (familyId determines family membership)
    const personId = await personRepository.create({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      nickname: form.nickname.trim() || undefined,
      bio: form.bio,
      gender: form.gender as 'male' | 'female',
      birthDate: form.birthDateUnknown ? undefined : form.birthDate || undefined,
      deathDate: form.deathDateUnknown ? undefined : form.deathDate || undefined,
      birthPlace: form.birthPlace || undefined,
      residenceLocation: form.residenceLocation || undefined,
      residenceLat: form.residenceLat,
      residenceLng: form.residenceLng,
      familyId: familyId || undefined,
      anecdotes: [],
    })

    // Auto-sync person details to life events
    syncPersonToLifeEvents(personId).catch(err =>
      console.error('[lifeEventSync] Failed:', err)
    )

    // Create parent relationships (new person is child of the selected parents)
    // Convention: personId1 -> type -> personId2 means "personId1 IS type OF personId2"
    // So "newPerson -> child -> father" means "newPerson is child of father"
    if (selectedFather.value) {
      await relationshipRepository.create(personId, selectedFather.value.id!, 'child')
    }
    if (selectedMother.value) {
      await relationshipRepository.create(personId, selectedMother.value.id!, 'child')
    }

    // Create spouse relationship
    if (selectedSpouse.value) {
      await relationshipRepository.create(personId, selectedSpouse.value.id!, 'spouse')
    }

    // Create other relationships
    for (const rel of otherRelationships.value) {
      try {
        await relationshipRepository.create(personId, rel.person.id!, rel.type)
      } catch (error) {
        console.error('Failed to create relationship:', error)
      }
    }

    emit('saved', personId)
  } catch (error) {
    console.error('Failed to save person:', error)
    alert('Failed to save person. Please try again.')
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div class="bg-theme-secondary border border-theme max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <!-- Header -->
        <div class="sticky top-0 bg-theme-secondary border-b border-theme px-4 py-3 flex items-center justify-between z-10">
          <h2 class="text-lg font-serif font-semibold text-theme-primary">Add Person</h2>
          <button
            @click="emit('close')"
            class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Progress bar -->
        <div class="px-4 pt-4">
          <div class="flex items-center gap-1">
            <template v-for="step in totalSteps" :key="step">
              <div
                :class="step <= currentStep ? 'bg-[var(--accent-bg)]' : 'bg-theme-tertiary'"
                class="h-1 flex-1 transition-colors"
              />
            </template>
          </div>
          <div class="flex items-center justify-between mt-2">
            <p class="text-xs text-theme-muted">
              Step {{ currentStep }} of {{ totalSteps }}: {{ stepTitles[currentStep - 1] }}
            </p>
          </div>
        </div>

        <!-- Step content -->
        <div class="px-4 py-6">
          <!-- Step 1: Basic Info -->
          <div v-if="currentStep === 1" class="space-y-5">
            <div class="grid grid-cols-2 gap-4">
              <div>
                <label class="block text-sm font-medium text-theme-primary mb-2">
                  First Name <span class="text-red-400">*</span>
                </label>
                <input
                  v-model="form.firstName"
                  type="text"
                  placeholder="e.g., Svetislav"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
                />
              </div>
              <div>
                <label class="block text-sm font-medium text-theme-primary mb-2">
                  Last Name <span class="text-red-400">*</span>
                </label>
                <input
                  v-model="form.lastName"
                  type="text"
                  placeholder="e.g., Stankovic"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
                />
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">Nickname</label>
              <input
                v-model="form.nickname"
                type="text"
                placeholder="e.g., Sveta (optional)"
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">
                Gender <span class="text-red-400">*</span>
              </label>
              <div class="flex gap-6">
                <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                  <input type="radio" v-model="form.gender" value="male" class="accent-[var(--accent-bg)]" />
                  Male
                </label>
                <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                  <input type="radio" v-model="form.gender" value="female" class="accent-[var(--accent-bg)]" />
                  Female
                </label>
              </div>
              <p v-if="!form.gender" class="text-xs text-red-400 mt-1">Please select a gender</p>
            </div>
          </div>

          <!-- Step 2: Dates & Places -->
          <div v-if="currentStep === 2" class="space-y-5">
            <div class="grid grid-cols-2 gap-4">
              <div>
                <label class="block text-sm font-medium text-theme-primary mb-2">Birth Date</label>
                <div class="flex items-center gap-2">
                  <input
                    v-model="form.birthDate"
                    type="date"
                    :disabled="form.birthDateUnknown"
                    :class="form.birthDateUnknown ? 'opacity-50' : ''"
                    class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
                  />
                  <button
                    type="button"
                    @click="toggleBirthDateUnknown"
                    :class="form.birthDateUnknown ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'border border-theme text-theme-muted hover:text-theme-primary'"
                    class="px-2 py-2 text-xs transition-colors"
                    title="Mark as unknown"
                  >?</button>
                </div>
                <p v-if="form.birthDateUnknown" class="text-xs text-theme-muted mt-1">Unknown</p>
              </div>
              <div>
                <label class="block text-sm font-medium text-theme-primary mb-2">Death Date</label>
                <div class="flex items-center gap-2">
                  <input
                    v-model="form.deathDate"
                    type="date"
                    :disabled="form.deathDateUnknown"
                    :class="form.deathDateUnknown ? 'opacity-50' : ''"
                    class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
                  />
                  <button
                    type="button"
                    @click="toggleDeathDateUnknown"
                    :class="form.deathDateUnknown ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'border border-theme text-theme-muted hover:text-theme-primary'"
                    class="px-2 py-2 text-xs transition-colors"
                    title="Mark as unknown"
                  >?</button>
                </div>
                <p v-if="form.deathDateUnknown" class="text-xs text-theme-muted mt-1">Unknown</p>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">Birth Place</label>
              <input
                v-model="form.birthPlace"
                type="text"
                placeholder="e.g., Belgrade, Serbia"
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
              />
            </div>

            <div class="relative">
              <label class="block text-sm font-medium text-theme-primary mb-2">Current Residence</label>
              <div class="relative">
                <input
                  v-model="form.residenceLocation"
                  @input="searchLocation(form.residenceLocation)"
                  @focus="form.residenceLocation.length >= 2 && searchLocation(form.residenceLocation)"
                  @blur="hideDropdown((v) => showLocationSuggestions = v)"
                  type="text"
                  placeholder="e.g., Bela Palanka, Serbia"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong pr-8"
                />
                <div v-if="isSearchingLocation" class="absolute right-2 top-1/2 -translate-y-1/2">
                  <svg class="w-4 h-4 animate-spin text-theme-muted" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                </div>
              </div>
              <div
                v-if="showLocationSuggestions && locationSuggestions.length > 0"
                class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-48 overflow-y-auto"
              >
                <div
                  v-for="(location, index) in locationSuggestions"
                  :key="index"
                  @mousedown.prevent="selectLocation(location)"
                  class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme last:border-b-0"
                >
                  <div class="font-medium truncate">{{ location.displayName.split(',')[0] }}</div>
                  <div class="text-xs text-theme-muted truncate">{{ location.displayName }}</div>
                </div>
              </div>
              <p class="text-xs text-theme-muted mt-1">Type to search for map positioning</p>
            </div>

            <!-- Bio moved here -->
            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">Biography</label>
              <textarea
                v-model="form.bio"
                rows="3"
                placeholder="Optional biography..."
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong resize-none"
              ></textarea>
            </div>
          </div>

          <!-- Step 3: Family & Relatives -->
          <div v-if="currentStep === 3" class="space-y-6">
            <!-- Parents Section -->
            <div class="space-y-3">
              <h3 class="text-sm font-semibold text-theme-primary">Parents</h3>
              <p class="text-xs text-theme-muted">Select this person's parents. Family will be derived automatically.</p>

              <div class="grid grid-cols-2 gap-4">
                <!-- Father -->
                <div class="relative">
                  <label class="block text-xs text-theme-muted mb-1">Father</label>
                  <div v-if="selectedFather" class="flex items-center gap-2 p-2 bg-theme-tertiary border border-theme">
                    <span class="text-sm text-theme-primary flex-1 truncate">{{ getDisplayName(selectedFather) }}</span>
                    <button @click="clearFather" class="text-theme-muted hover:text-red-400">
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  <div v-else>
                    <input
                      v-model="fatherSearch"
                      @focus="showFatherDropdown = true"
                      @blur="hideDropdown((v) => showFatherDropdown = v)"
                      type="text"
                      placeholder="Search father..."
                      class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
                    />
                    <div
                      v-if="showFatherDropdown && filteredFathers.length > 0"
                      class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-32 overflow-y-auto"
                    >
                      <div
                        v-for="person in filteredFathers"
                        :key="person.id"
                        @mousedown.prevent="selectFather(person)"
                        class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer"
                      >
                        {{ getDisplayName(person) }}
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mother -->
                <div class="relative">
                  <label class="block text-xs text-theme-muted mb-1">Mother</label>
                  <div v-if="selectedMother" class="flex items-center gap-2 p-2 bg-theme-tertiary border border-theme">
                    <span class="text-sm text-theme-primary flex-1 truncate">{{ getDisplayName(selectedMother) }}</span>
                    <button @click="clearMother" class="text-theme-muted hover:text-red-400">
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  <div v-else>
                    <input
                      v-model="motherSearch"
                      @focus="showMotherDropdown = true"
                      @blur="hideDropdown((v) => showMotherDropdown = v)"
                      type="text"
                      placeholder="Search mother..."
                      class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
                    />
                    <div
                      v-if="showMotherDropdown && filteredMothers.length > 0"
                      class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-32 overflow-y-auto"
                    >
                      <div
                        v-for="person in filteredMothers"
                        :key="person.id"
                        @mousedown.prevent="selectMother(person)"
                        class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer"
                      >
                        {{ getDisplayName(person) }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Derived family indicator -->
              <div v-if="derivedFamily" class="flex items-center gap-2 p-2 bg-green-500/10 border border-green-500/30 rounded">
                <svg class="w-4 h-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                </svg>
                <span class="text-sm text-theme-primary">
                  Family: <strong>{{ derivedFamily.family.name }}</strong>
                  <span class="text-theme-muted">(from {{ selectedFather?.familyId ? 'father' : 'mother' }})</span>
                </span>
              </div>
            </div>

            <!-- Spouse Section -->
            <div class="space-y-3">
              <h3 class="text-sm font-semibold text-theme-primary">Spouse</h3>
              <div class="relative">
                <div v-if="selectedSpouse" class="flex items-center gap-2 p-2 bg-theme-tertiary border border-theme">
                  <span class="text-sm text-theme-primary flex-1 truncate">{{ getDisplayName(selectedSpouse) }}</span>
                  <button @click="clearSpouse" class="text-theme-muted hover:text-red-400">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div v-else>
                  <input
                    v-model="spouseSearch"
                    @focus="showSpouseDropdown = true"
                    @blur="hideDropdown((v) => showSpouseDropdown = v)"
                    type="text"
                    placeholder="Search spouse..."
                    class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
                  />
                  <div
                    v-if="showSpouseDropdown && filteredSpouses.length > 0"
                    class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-32 overflow-y-auto"
                  >
                    <div
                      v-for="person in filteredSpouses"
                      :key="person.id"
                      @mousedown.prevent="selectSpouse(person)"
                      class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer"
                    >
                      {{ getDisplayName(person) }}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Other Relationships -->
            <div class="space-y-3">
              <h3 class="text-sm font-semibold text-theme-primary">Other Relationships</h3>

              <div class="p-3 border border-theme bg-theme-tertiary space-y-3">
                <select
                  v-model="newOtherRelationType"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none"
                >
                  <option value="">Add relationship...</option>
                  <option value="child">Child</option>
                  <option value="godfather">Godfather</option>
                  <option value="godchild">Godchild</option>
                  <option value="friend">Friend</option>
                </select>

                <div v-if="newOtherRelationType" class="relative">
                  <input
                    v-model="otherPersonSearch"
                    @focus="showOtherPersonDropdown = true"
                    @blur="hideDropdown((v) => showOtherPersonDropdown = v)"
                    type="text"
                    :placeholder="`Search ${relationshipLabels[newOtherRelationType]}...`"
                    class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary placeholder:text-theme-muted focus:outline-none"
                  />
                  <div
                    v-if="showOtherPersonDropdown && filteredOtherPersons.length > 0"
                    class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-32 overflow-y-auto"
                  >
                    <div
                      v-for="person in filteredOtherPersons"
                      :key="person.id"
                      @mousedown.prevent="addOtherRelationship(person)"
                      class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer"
                    >
                      {{ getDisplayName(person) }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Added relationships list -->
              <div v-if="otherRelationships.length > 0" class="space-y-2">
                <div
                  v-for="(rel, index) in otherRelationships"
                  :key="index"
                  class="flex items-center justify-between p-2 border border-theme bg-theme-tertiary"
                >
                  <span class="text-sm text-theme-primary">
                    <span class="text-theme-muted">{{ relationshipLabels[rel.type] }}:</span>
                    {{ getDisplayName(rel.person) }}
                  </span>
                  <button @click="removeOtherRelationship(index)" class="text-theme-muted hover:text-red-400">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- Family Selection (only if not derived) -->
            <div v-if="needsFamilySelection" class="space-y-3 pt-4 border-t border-theme">
              <h3 class="text-sm font-semibold text-theme-primary">Birth Family</h3>
              <p class="text-xs text-theme-muted">No parents selected. Please specify a family manually.</p>

              <div v-if="selectedFamily && !isCreatingNewFamily" class="flex items-center gap-2">
                <span class="px-2 py-1 text-sm bg-theme-tertiary border border-theme text-theme-primary">
                  {{ getFamilyDisplayText(selectedFamily) }}
                </span>
                <button @click="clearFamily" class="text-theme-muted hover:text-red-400">
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div v-else-if="isCreatingNewFamily" class="p-3 border border-theme bg-theme-tertiary space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-sm font-medium text-theme-primary">Create New Family</span>
                  <button @click="cancelCreateNewFamily" class="text-xs text-theme-muted hover:text-theme-primary">Cancel</button>
                </div>
                <input
                  v-model="familySearch"
                  type="text"
                  placeholder="Family name (e.g., STEFANOVIC)"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary uppercase focus:outline-none"
                />
                <input
                  v-model="newFamilyBirthPlace"
                  type="text"
                  placeholder="Origin place (optional)"
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none"
                />
              </div>

              <div v-else class="relative">
                <input
                  v-model="familySearch"
                  @focus="showFamilyDropdown = true"
                  @blur="hideDropdown((v) => showFamilyDropdown = v)"
                  type="text"
                  placeholder="Search or create family..."
                  class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary uppercase focus:outline-none"
                />
                <div
                  v-if="showFamilyDropdown"
                  class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme shadow-lg z-50 max-h-40 overflow-y-auto"
                >
                  <div
                    v-for="familyData in filteredFamilies"
                    :key="familyData.family.id"
                    @mousedown.prevent="selectFamily(familyData)"
                    class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme"
                  >
                    <div class="font-medium">{{ familyData.family.name }}</div>
                    <div v-if="familyData.founder || familyData.family.birthPlace" class="text-xs text-theme-muted">
                      <span v-if="familyData.founder">{{ getDisplayName(familyData.founder) }}</span>
                      <span v-if="familyData.founder && familyData.family.birthPlace"> · </span>
                      <span v-if="familyData.family.birthPlace">{{ familyData.family.birthPlace }}</span>
                    </div>
                  </div>
                  <div
                    v-if="familySearch.trim()"
                    @mousedown.prevent="startCreateNewFamily"
                    class="px-3 py-2 text-sm text-[var(--accent-bg)] hover:bg-theme-tertiary cursor-pointer border-t border-theme"
                  >
                    + Create "{{ familySearch.toUpperCase() }}"
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Navigation buttons -->
        <div class="sticky bottom-0 bg-theme-secondary border-t border-theme px-4 py-3">
          <div class="flex justify-between">
            <button
              v-if="currentStep > 1"
              @click="prevStep"
              class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
            >
              Back
            </button>
            <div v-else></div>

            <div class="flex gap-3">
              <button
                v-if="currentStep === totalSteps"
                @click="savePerson"
                :disabled="isSaving || !canProceed"
                class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 disabled:opacity-50"
              >
                {{ isSaving ? 'Saving...' : 'Save Person' }}
              </button>
              <button
                v-else
                @click="nextStep"
                :disabled="!canProceed"
                class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
