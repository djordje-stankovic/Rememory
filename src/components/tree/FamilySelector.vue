<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { useTreeBuilder } from '../../composables/useTreeBuilder'
import { familyRepository } from '../../db/repositories/FamilyRepository'
import type { Family, Person } from '../../types'
import { getDisplayName, formatFamilyName } from '../../types'

const emit = defineEmits<{
  (e: 'create-new-family'): void
  (e: 'family-selected'): void
}>()

const {
  currentFamilyName,
  currentFamilyId,
  allPersons,
  setFamilyById
} = useFamilyTree()

const { isNewFamilyMode } = useTreeBuilder()

const isOpen = ref(false)
const searchQuery = ref('')
const dropdownRef = ref<HTMLElement | null>(null)
const familiesWithFounders = ref<Array<{ family: Family; founder: Person | null }>>([])

// Load families with founders
async function loadFamilies() {
  const families = await familyRepository.getAllWithFounders()

  // Enhance with computed founders if not set
  familiesWithFounders.value = families.map(({ family, founder }) => {
    // If founder is already set, use it
    if (founder) {
      return { family, founder }
    }

    // Otherwise, find a representative person from this family (by familyId)
    const familyMember = allPersons.value.find(
      p => p.familyId === family.id
    )

    return { family, founder: familyMember || null }
  })
}

onMounted(() => {
  loadFamilies()
  document.addEventListener('click', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
})

// Reload families when dropdown opens (to catch any new families)
watch(isOpen, (newVal) => {
  if (newVal) {
    loadFamilies()
  }
})

// Also reload when allPersons changes (initial load)
watch(() => allPersons.value.length, () => {
  loadFamilies()
})

// Filter families by search query (searches name, founder name, and birthPlace)
const filteredFamilies = computed(() => {
  if (!searchQuery.value.trim()) {
    return familiesWithFounders.value
  }
  const query = searchQuery.value.toLowerCase()
  return familiesWithFounders.value.filter(({ family, founder }) => {
    if (family.name.toLowerCase().includes(query)) return true
    if (family.birthPlace?.toLowerCase().includes(query)) return true
    if (founder) {
      const founderName = getDisplayName(founder).toLowerCase()
      if (founderName.includes(query)) return true
    }
    return false
  })
})

// Get current family data with founder
const currentFamilyData = computed(() => {
  if (!currentFamilyId.value) return null
  return familiesWithFounders.value.find(({ family }) => family.id === currentFamilyId.value) || null
})

// Build subtitle for a family (founder + location)
function getFamilySubtitle(family: Family, founder: Person | null): string {
  const parts: string[] = []
  if (founder) {
    parts.push(getDisplayName(founder))
  }
  // Use family's birthPlace, or fall back to founder's birthPlace
  const location = family.birthPlace || founder?.birthPlace
  if (location) {
    parts.push(location)
  }
  return parts.join(' · ')
}

// Display text for the selector button
const displayText = computed(() => {
  return currentFamilyName.value || 'Select Family'
})

// Subtitle for the selector button
const displaySubtitle = computed(() => {
  if (isNewFamilyMode.value || !currentFamilyData.value) return ''
  return getFamilySubtitle(currentFamilyData.value.family, currentFamilyData.value.founder)
})

function toggleDropdown() {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    searchQuery.value = ''
  }
}

function selectFamily(familyData: { family: Family; founder: Person | null }) {
  if (familyData.family.id) {
    setFamilyById(familyData.family.id)
    emit('family-selected')
  }
  isOpen.value = false
  searchQuery.value = ''
}

function handleCreateNew() {
  isOpen.value = false
  searchQuery.value = ''
  emit('create-new-family')
}

// Close dropdown when clicking outside
function handleClickOutside(event: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}
</script>

<template>
  <div ref="dropdownRef" class="family-selector relative">
    <!-- Selector Button -->
    <button
      @click="toggleDropdown"
      class="flex items-center justify-center gap-2 px-6 py-2 bg-theme-secondary border border-theme rounded-full shadow-lg hover:bg-theme-tertiary transition-colors min-w-[480px]"
      :class="{ 'ring-2 ring-[var(--accent-bg)]': isNewFamilyMode }"
    >
      <span
        class="text-sm font-semibold text-[var(--accent-bg)]"
        style="font-family: 'Libre Baskerville', serif;"
      >
        {{ displayText }}
      </span>
      <!-- New badge when in new family mode -->
      <span
        v-if="isNewFamilyMode"
        class="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-[var(--accent-bg)] text-white rounded"
      >
        new
      </span>
      <span v-if="displaySubtitle && !isNewFamilyMode" class="text-sm text-theme-muted">
        · {{ displaySubtitle }}
      </span>
    </button>

    <!-- Dropdown Menu -->
    <Transition
      enter-active-class="transition ease-out duration-100"
      enter-from-class="transform opacity-0 scale-95"
      enter-to-class="transform opacity-100 scale-100"
      leave-active-class="transition ease-in duration-75"
      leave-from-class="transform opacity-100 scale-100"
      leave-to-class="transform opacity-0 scale-95"
    >
      <div
        v-if="isOpen"
        class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 bg-theme-secondary border border-theme rounded-lg shadow-xl overflow-hidden z-50"
      >
        <!-- Search Input -->
        <div class="p-2 border-b border-theme">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search families..."
            class="w-full px-3 py-1.5 text-sm bg-theme-primary border border-theme rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
            @click.stop
          />
        </div>

        <!-- Create New Family Option -->
        <button
          @click="handleCreateNew"
          class="w-full px-4 py-2.5 text-left text-sm font-medium text-[var(--accent-bg)] hover:bg-theme-tertiary border-b border-theme flex items-center gap-2"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
          Create New Family
        </button>

        <!-- Family List -->
        <div class="max-h-60 overflow-y-auto">
          <button
            v-for="{ family, founder } in filteredFamilies"
            :key="family.id"
            @click="selectFamily({ family, founder })"
            class="w-full px-4 py-2.5 text-left hover:bg-theme-tertiary flex items-start justify-between gap-2"
            :class="{ 'bg-theme-tertiary': currentFamilyId === family.id }"
          >
            <div class="flex flex-col min-w-0">
              <span
                class="text-sm font-semibold truncate"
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
              v-if="currentFamilyId === family.id"
              class="w-4 h-4 text-[var(--accent-bg)] flex-shrink-0 mt-0.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
            </svg>
          </button>

          <!-- Empty State -->
          <div
            v-if="filteredFamilies.length === 0"
            class="px-4 py-3 text-sm text-theme-muted text-center"
          >
            {{ searchQuery ? 'No families match your search' : 'No families yet' }}
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.family-selector {
  font-family: Inter, system-ui, sans-serif;
}
</style>
