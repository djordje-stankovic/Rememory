<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { familyRepository } from '../../db/repositories/FamilyRepository'
import { useFamilyTree } from '../../composables/useFamilyTree'
import type { Family, Person } from '../../types'
import { getDisplayName, formatFamilyName } from '../../types'

const props = defineProps<{
  show: boolean
  initialSearchQuery?: string
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  create: [name: string, birthPlace: string]
  selectFamily: [familyId: number]
}>()

const { allPersons } = useFamilyTree()

// Search/select state
const searchQuery = ref('')
const familiesWithFounders = ref<Array<{ family: Family; founder: Person | null }>>([])
const isLoading = ref(false)

// Create mode state
const isCreateMode = ref(false)
const newFamilyName = ref('')
const birthPlace = ref('')

// Normalize Serbian characters for search
function normalizeSerbian(text: string): string {
  return text
    .toLowerCase()
    .replace(/č/g, 'c')
    .replace(/ć/g, 'c')
    .replace(/đ/g, 'd')
    .replace(/š/g, 's')
    .replace(/ž/g, 'z')
}

// Load families with founders
async function loadFamilies() {
  isLoading.value = true
  try {
    const families = await familyRepository.getAllWithFounders()

    familiesWithFounders.value = families.map(({ family, founder }) => {
      if (founder) {
        return { family, founder }
      }
      // Find a representative person from this family
      const familyMember = allPersons.value.find(p => p.familyId === family.id)
      return { family, founder: familyMember || null }
    })
  } finally {
    isLoading.value = false
  }
}

// Filter families by search query
const filteredFamilies = computed(() => {
  if (!searchQuery.value.trim()) {
    return familiesWithFounders.value
  }
  const query = normalizeSerbian(searchQuery.value)
  return familiesWithFounders.value.filter(({ family, founder }) => {
    if (normalizeSerbian(family.name).includes(query)) return true
    if (family.birthPlace && normalizeSerbian(family.birthPlace).includes(query)) return true
    if (founder) {
      const founderName = normalizeSerbian(getDisplayName(founder))
      if (founderName.includes(query)) return true
    }
    return false
  })
})

// Check if search query matches any existing family exactly (case insensitive)
const exactMatch = computed(() => {
  if (!searchQuery.value.trim()) return null
  const query = searchQuery.value.trim().toLowerCase()
  return familiesWithFounders.value.find(({ family }) =>
    family.name.toLowerCase() === query
  )
})

// Check if we should show the "create new" option
const showCreateOption = computed(() => {
  return searchQuery.value.trim() && !exactMatch.value
})

// Build subtitle for a family (founder + location)
function getFamilySubtitle(family: Family, founder: Person | null): string {
  const parts: string[] = []
  if (founder) {
    parts.push(getDisplayName(founder))
  }
  const location = family.birthPlace || founder?.birthPlace
  if (location) {
    parts.push(location)
  }
  return parts.join(' · ')
}

// Reset state when modal opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    searchQuery.value = props.initialSearchQuery || ''
    isCreateMode.value = false
    newFamilyName.value = ''
    birthPlace.value = ''
    loadFamilies()
  }
})

// Also load on mount if already showing
onMounted(() => {
  if (props.show) {
    loadFamilies()
  }
})

function cancel() {
  emit('update:show', false)
}

function selectFamily(familyData: { family: Family; founder: Person | null }) {
  if (familyData.family.id) {
    emit('selectFamily', familyData.family.id)
    emit('update:show', false)
  }
}

function enterCreateMode() {
  newFamilyName.value = searchQuery.value.trim()
  isCreateMode.value = true
}

function backToSearch() {
  isCreateMode.value = false
}

function confirmCreate() {
  if (newFamilyName.value.trim()) {
    emit('create', newFamilyName.value.trim(), birthPlace.value.trim())
    emit('update:show', false)
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 bg-black/50 flex items-center justify-center z-[2000]"
    >
      <div class="bg-theme-secondary border border-theme rounded-lg shadow-xl w-full max-w-md overflow-hidden">
        <!-- Header -->
        <div class="p-4 border-b border-theme">
          <h3
            class="text-lg font-semibold text-theme-primary"
            style="font-family: 'Libre Baskerville', serif;"
          >
            {{ isCreateMode ? 'Create New Family' : 'Select or Create Family' }}
          </h3>
          <p v-if="!isCreateMode" class="text-sm text-theme-muted mt-1">
            Search for an existing family or create a new one
          </p>
        </div>

        <!-- Search Mode -->
        <div v-if="!isCreateMode" class="p-4">
          <!-- Search Input -->
          <div class="relative mb-3">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search family name..."
              class="w-full px-4 py-2.5 text-sm bg-theme-primary border border-theme rounded-lg
                     focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent
                     text-theme-primary placeholder:text-theme-muted"
              autofocus
              @keyup.enter="showCreateOption ? enterCreateMode() : (filteredFamilies.length === 1 ? selectFamily(filteredFamilies[0]) : null)"
            />
            <svg
              v-if="isLoading"
              class="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-theme-muted animate-spin"
              fill="none" viewBox="0 0 24 24"
            >
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
          </div>

          <!-- Create New Option (when no exact match) -->
          <button
            v-if="showCreateOption"
            @click="enterCreateMode"
            class="w-full px-4 py-3 mb-2 text-left text-sm font-medium text-[var(--accent-bg)]
                   bg-[var(--accent-bg)]/10 hover:bg-[var(--accent-bg)]/20 rounded-lg
                   flex items-center gap-2 transition-colors"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Create "{{ searchQuery.trim() }}" family
          </button>

          <!-- Family List -->
          <div class="max-h-64 overflow-y-auto rounded-lg border border-theme">
            <button
              v-for="{ family, founder } in filteredFamilies"
              :key="family.id"
              @click="selectFamily({ family, founder })"
              class="w-full px-4 py-3 text-left hover:bg-theme-tertiary flex items-start justify-between gap-2 border-b border-theme last:border-b-0 transition-colors"
            >
              <div class="flex flex-col min-w-0">
                <span
                  class="text-sm font-semibold text-theme-primary truncate"
                  style="font-family: 'Libre Baskerville', serif;"
                >
                  {{ formatFamilyName(family.name) }}
                </span>
                <span
                  v-if="getFamilySubtitle(family, founder)"
                  class="text-xs text-theme-muted truncate"
                >
                  {{ getFamilySubtitle(family, founder) }}
                </span>
              </div>
              <svg
                class="w-4 h-4 text-theme-muted flex-shrink-0 mt-0.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <!-- Empty State -->
            <div
              v-if="filteredFamilies.length === 0 && !showCreateOption"
              class="px-4 py-6 text-sm text-theme-muted text-center"
            >
              <template v-if="searchQuery">
                No families match "{{ searchQuery }}"
              </template>
              <template v-else>
                No families yet. Start typing to create one.
              </template>
            </div>
          </div>
        </div>

        <!-- Create Mode -->
        <div v-else class="p-4">
          <div class="space-y-4">
            <!-- Family Name -->
            <div>
              <label class="block text-sm font-medium text-theme-secondary mb-1">
                Family Name <span class="text-red-500">*</span>
              </label>
              <input
                v-model="newFamilyName"
                type="text"
                placeholder="e.g., Smith, Johnson..."
                class="w-full px-3 py-2 text-sm bg-theme-primary border border-theme rounded
                       focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent
                       text-theme-primary placeholder:text-theme-muted uppercase"
                @keyup.enter="confirmCreate"
                autofocus
              />
              <p class="text-xs text-theme-muted mt-1">The family surname (will be displayed in uppercase)</p>
            </div>

            <!-- Birth Place -->
            <div>
              <label class="block text-sm font-medium text-theme-secondary mb-1">
                Place of Origin
              </label>
              <input
                v-model="birthPlace"
                type="text"
                placeholder="e.g., Dublin, Ireland..."
                class="w-full px-3 py-2 text-sm bg-theme-primary border border-theme rounded
                       focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent
                       text-theme-primary placeholder:text-theme-muted"
                @keyup.enter="confirmCreate"
              />
              <p class="text-xs text-theme-muted mt-1">Optional: Where the family originates from</p>
            </div>
          </div>
        </div>

        <!-- Actions -->
        <div class="flex justify-between gap-3 p-4 border-t border-theme bg-theme-tertiary/50">
          <button
            v-if="isCreateMode"
            @click="backToSearch"
            class="px-4 py-2 text-sm font-medium text-theme-secondary hover:text-theme-primary
                   transition-colors flex items-center gap-1"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </button>
          <div v-else></div>

          <div class="flex gap-3">
            <button
              @click="cancel"
              class="px-4 py-2 text-sm font-medium text-theme-secondary hover:text-theme-primary
                     border border-theme rounded hover:bg-theme-tertiary transition-colors"
            >
              Cancel
            </button>
            <button
              v-if="isCreateMode"
              @click="confirmCreate"
              :disabled="!newFamilyName.trim()"
              class="px-4 py-2 text-sm font-medium text-white bg-[var(--accent-bg)] rounded
                     hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Create Family
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
