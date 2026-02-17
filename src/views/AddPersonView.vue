<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { geocodingService, type GeocodedLocation } from '../services/geocodingService'
import { usePersonSelection } from '../composables/usePersonSelection'
import { useFamilyTree } from '../composables/useFamilyTree'
import { useToastStore } from '../stores/toastStore'
import Stepper from '../components/ui/Stepper.vue'
import { syncPersonToLifeEvents } from '../services/lifeEventSync'
import type { Person, RelationshipType } from '../types'
import { relationshipLabels, getDisplayName } from '../types'

const router = useRouter()
const { t } = useI18n()
const { selectPerson } = usePersonSelection()
const { refresh: refreshFamilyTree } = useFamilyTree()
const toast = useToastStore()

// Wizard state
const currentStep = ref(1)
const totalSteps = 4
const isSaving = ref(false)

// Step definitions for stepper
const steps = computed(() => [
  { label: t('addPerson.basicInfo'), description: t('addPerson.nameAndGender') },
  { label: t('addPerson.dates'), description: t('addPerson.birthAndPlaces') },
  { label: t('addPerson.bio'), description: t('addPerson.biography') },
  { label: t('addPerson.relations'), description: t('addPerson.familyLinks') }
])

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
})

// Location search state
const locationSuggestions = ref<GeocodedLocation[]>([])
const isSearchingLocation = ref(false)
const showLocationSuggestions = ref(false)
let locationSearchTimeout: ReturnType<typeof setTimeout> | null = null

// Relationships state
const allPersons = ref<Person[]>([])
const newRelationType = ref<RelationshipType | ''>('')
const personSearch = ref('')
const pendingRelationships = ref<{ type: RelationshipType; person: Person }[]>([])

// Load all persons for relationship selection
onMounted(async () => {
  allPersons.value = await personRepository.getAll()
})

// Computed
const canProceed = computed(() => {
  if (currentStep.value === 1) {
    return form.firstName.trim().length > 0 && form.lastName.trim().length > 0
  }
  return true
})

const filteredPersons = computed(() => {
  if (!personSearch.value.trim()) return []
  const search = personSearch.value.toLowerCase()
  return allPersons.value
    .filter(p => getDisplayName(p).toLowerCase().includes(search))
    .filter(p => !pendingRelationships.value.some(rel => rel.person.id === p.id))
    .slice(0, 10)
})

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

// Location search
const searchLocation = (query: string) => {
  if (locationSearchTimeout) {
    clearTimeout(locationSearchTimeout)
  }

  // Clear cached coordinates when user types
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

const hideLocationSuggestions = () => {
  setTimeout(() => {
    showLocationSuggestions.value = false
  }, 200)
}

// Relationships
const addRelationship = (person: Person) => {
  if (!newRelationType.value) return

  pendingRelationships.value.push({
    type: newRelationType.value,
    person,
  })

  personSearch.value = ''
  newRelationType.value = ''
}

const removeRelationship = (index: number) => {
  pendingRelationships.value.splice(index, 1)
}

const getRelationshipDisplayLabel = (type: RelationshipType) => {
  return relationshipLabels[type]
}

// Save person (full or quick)
const savePerson = async (quickSave = false) => {
  if (isSaving.value) return
  isSaving.value = true

  try {
    // Create person
    const personId = await personRepository.create({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      nickname: form.nickname.trim() || undefined,
      bio: form.bio,
      gender: form.gender || undefined,
      birthDate: form.birthDate || undefined,
      deathDate: form.deathDate || undefined,
      birthPlace: form.birthPlace || undefined,
      residenceLocation: form.residenceLocation || undefined,
      residenceLat: form.residenceLat,
      residenceLng: form.residenceLng,
      anecdotes: [],
    })

    // Auto-sync person details to life events
    syncPersonToLifeEvents(personId).catch(err =>
      console.error('[lifeEventSync] Failed:', err)
    )

    // Create relationships (only for full save)
    if (!quickSave) {
      for (const rel of pendingRelationships.value) {
        try {
          await relationshipRepository.create(
            personId,
            rel.person.id!,
            rel.type
          )
        } catch (error) {
          console.error('Failed to create relationship:', error)
        }
      }
    }

    // Refresh the family tree data
    await refreshFamilyTree()

    // Show success toast
    toast.success(`${form.firstName} ${form.lastName} ${t('addPerson.addedSuccessfully')}`)

    // Navigate to home and open the new person's panel
    router.push('/')
    setTimeout(() => {
      selectPerson(personId)
    }, 100)
  } catch (error) {
    console.error('Failed to save person:', error)
    toast.error(t('addPerson.saveFailed'))
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-theme-primary">
    <!-- Header -->
    <header class="border-b border-theme bg-theme-secondary">
      <div class="max-w-2xl mx-auto px-6 py-4 flex items-center justify-between">
        <h1 class="text-xl font-serif font-semibold text-theme-primary">{{ t('addPerson.title') }}</h1>
        <router-link
          to="/"
          class="text-sm text-theme-muted hover:text-theme-primary transition-colors"
        >
          {{ t('common.cancel') }}
        </router-link>
      </div>
    </header>

    <!-- Stepper -->
    <div class="max-w-2xl mx-auto px-6 pt-6">
      <Stepper
        :steps="steps"
        :current-step="currentStep"
        :allow-skip="true"
        @step-click="(step) => currentStep = step"
      />
    </div>

    <!-- Step content -->
    <div class="max-w-2xl mx-auto px-6 py-8">
      <!-- Step 1: Basic Info -->
      <div v-if="currentStep === 1" class="space-y-6">
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">
              {{ t('person.firstName') }} <span class="text-red-400">*</span>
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
              {{ t('person.lastName') }} <span class="text-red-400">*</span>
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
          <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.nickname') }}</label>
          <input
            v-model="form.nickname"
            type="text"
            placeholder="e.g., Sveta (optional)"
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
          />
          <p class="text-xs text-theme-muted mt-1">{{ t('addPerson.nicknameHint') }}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('person.gender') }}</label>
          <div class="flex gap-6">
            <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
              <input
                type="radio"
                v-model="form.gender"
                value="male"
                class="accent-[var(--accent-bg)]"
              />
              {{ t('person.maleGender') }}
            </label>
            <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
              <input
                type="radio"
                v-model="form.gender"
                value="female"
                class="accent-[var(--accent-bg)]"
              />
              {{ t('person.femaleGender') }}
            </label>
          </div>
        </div>
      </div>

      <!-- Step 2: Dates & Places -->
      <div v-if="currentStep === 2" class="space-y-6">
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.birthDate') }}</label>
            <input
              v-model="form.birthDate"
              type="date"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.deathDate') }}</label>
            <input
              v-model="form.deathDate"
              type="date"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('person.birthPlace') }}</label>
          <input
            v-model="form.birthPlace"
            type="text"
            placeholder="e.g., Belgrade, Serbia"
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
          />
        </div>

        <div class="relative">
          <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.currentResidence') }}</label>
          <div class="relative">
            <input
              v-model="form.residenceLocation"
              @input="searchLocation(form.residenceLocation)"
              @focus="form.residenceLocation.length >= 2 && searchLocation(form.residenceLocation)"
              @blur="hideLocationSuggestions"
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

          <!-- Location suggestions dropdown -->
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

          <p class="text-xs text-theme-muted mt-1">{{ t('addPerson.locationHint') }}</p>
        </div>
      </div>

      <!-- Step 3: Bio & Family -->
      <div v-if="currentStep === 3" class="space-y-6">
        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.biography') }}</label>
          <textarea
            v-model="form.bio"
            rows="5"
            placeholder="Write a brief biography..."
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong resize-none"
          ></textarea>
        </div>

      </div>

      <!-- Step 4: Relationships -->
      <div v-if="currentStep === 4" class="space-y-6">
        <p class="text-sm text-theme-muted">
          {{ t('addPerson.relationsDesc') }}
        </p>

        <!-- Add relationship form -->
        <div class="p-4 border border-theme bg-theme-tertiary space-y-4">
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('addPerson.relationshipType') }}</label>
            <select
              v-model="newRelationType"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary focus:outline-none focus:border-theme-strong"
            >
              <option value="">{{ t('addPerson.selectRelationship') }}</option>
              <option value="spouse">Spouse</option>
              <option value="parent">Parent</option>
              <option value="child">Child</option>
              <option value="godfather">Godfather</option>
              <option value="godchild">Godchild</option>
              <option value="friend">Friend</option>
            </select>
          </div>

          <div v-if="newRelationType">
            <label class="block text-sm font-medium text-theme-primary mb-2">
              Select {{ getRelationshipDisplayLabel(newRelationType) }}
            </label>
            <input
              v-model="personSearch"
              type="text"
              :placeholder="t('addPerson.searchByName')"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-secondary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />

            <!-- Person search results -->
            <div v-if="filteredPersons.length > 0" class="mt-2 border border-theme max-h-40 overflow-y-auto">
              <div
                v-for="person in filteredPersons"
                :key="person.id"
                @click="addRelationship(person)"
                class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme last:border-b-0"
              >
                {{ getDisplayName(person) }}
              </div>
            </div>
            <p v-else-if="personSearch.length > 0" class="mt-2 text-xs text-theme-muted">
              {{ t('addPerson.noMatch') }}
            </p>
          </div>
        </div>

        <!-- Pending relationships list -->
        <div v-if="pendingRelationships.length > 0">
          <h4 class="text-sm font-medium text-theme-primary mb-3">{{ t('addPerson.relationsToAdd') }}</h4>
          <div class="space-y-2">
            <div
              v-for="(rel, index) in pendingRelationships"
              :key="index"
              class="flex items-center justify-between p-3 border border-theme bg-theme-tertiary"
            >
              <div class="text-sm text-theme-primary">
                <span class="text-theme-muted">{{ getRelationshipDisplayLabel(rel.type) }}:</span>
                {{ getDisplayName(rel.person) }}
              </div>
              <button
                @click="removeRelationship(index)"
                class="text-theme-muted hover:text-red-400 transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Navigation buttons -->
    <div class="max-w-2xl mx-auto px-6 py-6 border-t border-theme">
      <div class="flex justify-between items-center">
        <button
          v-if="currentStep > 1"
          @click="prevStep"
          class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors rounded-lg"
        >
          {{ t('addPerson.back') }}
        </button>
        <div v-else></div>

        <div class="flex gap-3 items-center">
          <!-- Quick Save option (available after step 1) -->
          <button
            v-if="currentStep > 1 && currentStep < 4"
            @click="savePerson(true)"
            :disabled="isSaving || !canProceed"
            class="px-4 py-2 text-sm text-theme-secondary hover:text-theme-primary transition-colors"
          >
            {{ t('addPerson.saveExit') }}
          </button>

          <button
            v-if="currentStep === 4"
            @click="savePerson(false)"
            :disabled="isSaving || !canProceed"
            class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50 rounded-lg"
          >
            {{ isSaving ? t('settings.saving') : t('addPerson.savePerson') }}
          </button>
          <button
            v-else
            @click="nextStep"
            :disabled="!canProceed"
            class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50 rounded-lg"
          >
            {{ t('addPerson.next') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
