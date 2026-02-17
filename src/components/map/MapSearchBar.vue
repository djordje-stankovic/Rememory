<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import { normalizeSerbian } from '../../composables/useSmartSearch'

const props = defineProps<{
  modelValue: string
  showResults: boolean
  persons: Person[]
  profilePictures?: Map<number, string>
  geocodedLocations: Map<number, { lat: number; lng: number; address: string }>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:showResults': [value: boolean]
  selectPerson: [personId: number]
  selectLocation: [location: string, personIds: number[]]
}>()

const highlightIndex = ref(0)

// Get unique locations with person counts
const locationGroups = computed(() => {
  const groups = new Map<string, { location: string; persons: Person[]; hasCoords: boolean }>()

  for (const person of props.persons) {
    const location = person.residenceLocation || person.birthPlace
    if (!location) continue

    const normalized = location.toLowerCase().trim()
    if (!groups.has(normalized)) {
      const hasCoords = person.id ? props.geocodedLocations.has(person.id) : false
      groups.set(normalized, {
        location,
        persons: [],
        hasCoords
      })
    }
    groups.get(normalized)!.persons.push(person)
    // Update hasCoords if any person has coordinates
    if (person.id && props.geocodedLocations.has(person.id)) {
      groups.get(normalized)!.hasCoords = true
    }
  }

  // Sort by person count (descending)
  return Array.from(groups.values()).sort((a, b) => b.persons.length - a.persons.length)
})

// Filter locations and persons based on search query
const searchResults = computed(() => {
  const query = props.modelValue.trim().toLowerCase()
  if (!query) return { locations: [], persons: [] }

  const normalizedQuery = normalizeSerbian(query)

  // Search locations
  const matchingLocations = locationGroups.value.filter(group => {
    const normalizedLocation = normalizeSerbian(group.location.toLowerCase())
    return normalizedLocation.includes(normalizedQuery)
  }).slice(0, 5)

  // Search persons by name
  const matchingPersons = props.persons.filter(p => {
    const name = normalizeSerbian(getDisplayName(p).toLowerCase())
    return name.includes(normalizedQuery)
  }).slice(0, 5)

  return { locations: matchingLocations, persons: matchingPersons }
})

// Total items for keyboard navigation
const totalItems = computed(() => {
  return searchResults.value.locations.length + searchResults.value.persons.length
})

// Get initials for fallback avatar
function getInitials(person: Person): string {
  const name = getDisplayName(person)
  const parts = name.split(' ').filter(Boolean)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

// Get profile picture URL for a person
function getProfilePicture(personId: number): string | undefined {
  return props.profilePictures?.get(personId)
}

// Get person's location
function getPersonLocation(person: Person): string | null {
  return person.residenceLocation || person.birthPlace || null
}

// Reset highlight when query changes
watch(() => props.modelValue, () => {
  highlightIndex.value = 0
})

const handleInput = (event: Event) => {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

const handleFocus = () => {
  emit('update:showResults', true)
}

const handleBlur = () => {
  setTimeout(() => {
    emit('update:showResults', false)
  }, 150)
}

const handleKeydown = (event: KeyboardEvent) => {
  const total = totalItems.value

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      if (total > 0) {
        highlightIndex.value = (highlightIndex.value + 1) % total
      }
      break
    case 'ArrowUp':
      event.preventDefault()
      if (total > 0) {
        highlightIndex.value = highlightIndex.value <= 0 ? total - 1 : highlightIndex.value - 1
      }
      break
    case 'Enter':
      event.preventDefault()
      handleEnterKey()
      break
    case 'Escape':
      event.preventDefault()
      emit('update:modelValue', '')
      emit('update:showResults', false)
      highlightIndex.value = 0
      break
  }
}

const handleEnterKey = () => {
  const { locations, persons } = searchResults.value
  const idx = highlightIndex.value

  if (idx < locations.length) {
    // Selected a location
    const loc = locations[idx]
    handleSelectLocation(loc.location, loc.persons.map(p => p.id!).filter(Boolean))
  } else {
    // Selected a person
    const personIdx = idx - locations.length
    if (personIdx < persons.length) {
      handleSelectPerson(persons[personIdx].id!)
    }
  }
}

const handleSelectLocation = (location: string, personIds: number[]) => {
  emit('selectLocation', location, personIds)
  emit('update:modelValue', '')
  emit('update:showResults', false)
}

const handleSelectPerson = (personId: number) => {
  emit('selectPerson', personId)
  emit('update:modelValue', '')
  emit('update:showResults', false)
}

// Highlight matched text
const highlightMatch = (text: string): string => {
  const query = props.modelValue.trim()
  if (!query) return text

  const normalizedQuery = normalizeSerbian(query.toLowerCase())
  const normalizedText = normalizeSerbian(text.toLowerCase())

  const matchIndex = normalizedText.indexOf(normalizedQuery)
  if (matchIndex === -1) return text

  const before = text.slice(0, matchIndex)
  const match = text.slice(matchIndex, matchIndex + query.length)
  const after = text.slice(matchIndex + query.length)

  return `${before}<strong>${match}</strong>${after}`
}
</script>

<template>
  <div class="relative">
    <input
      :value="modelValue"
      type="text"
      placeholder="Search places or people..."
      class="w-72 px-4 py-2 text-sm bg-theme-secondary border border-theme rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent text-theme-primary placeholder:text-theme-muted shadow-lg transition-all"
      @input="handleInput"
      @focus="handleFocus"
      @blur="handleBlur"
      @keydown="handleKeydown"
    />
    <svg
      class="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-theme-muted pointer-events-none"
      fill="none" viewBox="0 0 24 24" stroke="currentColor"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>

    <!-- Search results dropdown -->
    <div
      v-if="showResults && (searchResults.locations.length > 0 || searchResults.persons.length > 0)"
      class="absolute left-0 top-full mt-2 w-96 bg-theme-secondary border border-theme rounded-lg shadow-xl overflow-hidden max-h-96 overflow-y-auto"
    >
      <!-- Locations section -->
      <div v-if="searchResults.locations.length > 0">
        <div class="px-3 py-1.5 text-xs font-medium text-theme-muted bg-theme-tertiary border-b border-theme flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          </svg>
          Places
        </div>
        <div
          v-for="(group, index) in searchResults.locations"
          :key="group.location"
          @mousedown.prevent="handleSelectLocation(group.location, group.persons.map(p => p.id!).filter(Boolean))"
          @mouseenter="highlightIndex = index"
          :class="[
            'px-4 py-2.5 cursor-pointer transition-colors',
            highlightIndex === index ? 'bg-[var(--accent-bg)]/20' : 'hover:bg-theme-tertiary'
          ]"
        >
          <div class="flex items-center justify-between">
            <span class="text-sm text-theme-primary font-medium" v-html="highlightMatch(group.location)"></span>
            <span class="text-xs text-theme-muted bg-theme-tertiary px-2 py-0.5 rounded-full">
              {{ group.persons.length }} {{ group.persons.length === 1 ? 'person' : 'people' }}
            </span>
          </div>
          <!-- Preview of people at this location -->
          <div class="flex items-center gap-1 mt-1.5">
            <div
              v-for="person in group.persons.slice(0, 4)"
              :key="person.id"
              class="w-6 h-6 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center border border-theme-strong -ml-1 first:ml-0"
              :title="getDisplayName(person)"
            >
              <img
                v-if="getProfilePicture(person.id!)"
                :src="getProfilePicture(person.id!)"
                :alt="getDisplayName(person)"
                class="w-full h-full object-cover"
              />
              <span v-else class="text-[8px] font-medium text-theme-muted">
                {{ getInitials(person) }}
              </span>
            </div>
            <span v-if="group.persons.length > 4" class="text-xs text-theme-muted ml-1">
              +{{ group.persons.length - 4 }}
            </span>
          </div>
        </div>
      </div>

      <!-- Persons section -->
      <div v-if="searchResults.persons.length > 0">
        <div class="px-3 py-1.5 text-xs font-medium text-theme-muted bg-theme-tertiary border-b border-theme flex items-center gap-1.5"
          :class="searchResults.locations.length > 0 ? 'border-t' : ''"
        >
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          People
        </div>
        <div
          v-for="(person, index) in searchResults.persons"
          :key="person.id"
          @mousedown.prevent="handleSelectPerson(person.id!)"
          @mouseenter="highlightIndex = searchResults.locations.length + index"
          :class="[
            'px-4 py-2 cursor-pointer transition-colors flex items-center gap-2',
            highlightIndex === searchResults.locations.length + index ? 'bg-[var(--accent-bg)]/20' : 'hover:bg-theme-tertiary'
          ]"
        >
          <!-- Profile picture or initials avatar -->
          <div class="w-7 h-7 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center flex-shrink-0">
            <img
              v-if="getProfilePicture(person.id!)"
              :src="getProfilePicture(person.id!)"
              :alt="getDisplayName(person)"
              class="w-full h-full object-cover"
            />
            <span v-else class="text-[10px] font-medium text-theme-muted">
              {{ getInitials(person) }}
            </span>
          </div>
          <!-- Person info -->
          <div class="flex-1 min-w-0">
            <span class="text-sm text-theme-primary" v-html="highlightMatch(getDisplayName(person))"></span>
            <span v-if="getPersonLocation(person)" class="text-xs text-theme-muted ml-2">
              {{ getPersonLocation(person) }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
