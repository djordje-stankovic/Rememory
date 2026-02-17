<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import { useSmartSearch, normalizeSerbian } from '../../composables/useSmartSearch'

const props = defineProps<{
  modelValue: string
  showResults: boolean
  persons: Person[]
  variant?: 'landing' | 'compact'
  getFamilyNameById: (familyId: number | undefined) => string | undefined
  profilePictures?: Map<number, string>
}>()

// Debounced state for showing profile pictures and add option
const showPhotos = ref(false)
const showAddOptionDelayed = ref(false)
const highlightIndex = ref(0)
let photoDebounceTimer: ReturnType<typeof setTimeout> | null = null
let addOptionDebounceTimer: ReturnType<typeof setTimeout> | null = null

// Debounce profile picture display - wait 400ms after user stops typing
// Debounce "Add person" option - wait 1000ms after user stops typing
watch(() => props.modelValue, () => {
  showPhotos.value = false
  showAddOptionDelayed.value = false
  highlightIndex.value = 0

  if (photoDebounceTimer) clearTimeout(photoDebounceTimer)
  if (addOptionDebounceTimer) clearTimeout(addOptionDebounceTimer)

  photoDebounceTimer = setTimeout(() => {
    showPhotos.value = true
  }, 400)

  addOptionDebounceTimer = setTimeout(() => {
    showAddOptionDelayed.value = true
  }, 1000)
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

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:showResults': [value: boolean]
  selectPerson: [personId: number]
  addPerson: [name: string]
  focus: []
  blur: []
  keydown: [event: KeyboardEvent]
}>()

// Smart search with relevance scoring
const { search: smartSearch } = useSmartSearch()

const filteredPersons = computed(() => {
  if (!props.modelValue.trim()) return []
  return smartSearch(props.modelValue, props.persons, 8).map(sr => sr.person)
})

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

// Get person origin
const getPersonOrigin = (person: Person): string | null => {
  return person.birthPlace || person.residenceLocation || null
}

// Check if we should show "Add person" option (after 1s delay when query >= 2 chars)
const showAddPersonOption = computed(() => {
  return props.modelValue.trim().length >= 2 && showAddOptionDelayed.value
})

// Format search query for "Add person" option
const getSearchNameFormatted = computed(() => {
  const query = props.modelValue.trim()
  if (!query) return ''
  return query.split(' ').filter(Boolean).map(word =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  ).join(' ')
})

const handleInput = (event: Event) => {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

const handleFocus = () => {
  emit('update:showResults', true)
  emit('focus')
}

const handleBlur = () => {
  setTimeout(() => {
    emit('update:showResults', false)
    emit('blur')
  }, 150)
}

const handleKeydown = (event: KeyboardEvent) => {
  const results = filteredPersons.value
  const hasAddOption = showAddPersonOption.value
  const totalItems = results.length + (hasAddOption ? 1 : 0)

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      if (totalItems > 0) {
        highlightIndex.value = (highlightIndex.value + 1) % totalItems
      }
      break
    case 'ArrowUp':
      event.preventDefault()
      if (totalItems > 0) {
        highlightIndex.value = highlightIndex.value <= 0
          ? totalItems - 1
          : highlightIndex.value - 1
      }
      break
    case 'Enter':
      event.preventDefault()
      if (highlightIndex.value < results.length && results.length > 0) {
        emit('selectPerson', results[highlightIndex.value].id!)
      } else if (hasAddOption && highlightIndex.value === results.length) {
        handleAddPerson()
      }
      break
    case 'Escape':
      event.preventDefault()
      emit('update:modelValue', '')
      emit('update:showResults', false)
      highlightIndex.value = 0
      break
  }
  emit('keydown', event)
}

const handleSelectPerson = (personId: number) => {
  emit('selectPerson', personId)
  emit('update:modelValue', '')
  emit('update:showResults', false)
}

const handleAddPerson = () => {
  emit('addPerson', getSearchNameFormatted.value)
  emit('update:modelValue', '')
  emit('update:showResults', false)
}

const isLanding = computed(() => props.variant === 'landing')
</script>

<template>
  <div :class="isLanding ? 'relative w-full max-w-2xl px-8' : 'relative'">
    <input
      :value="modelValue"
      type="text"
      placeholder="Search people..."
      :class="isLanding
        ? 'w-full px-6 py-3 text-lg bg-theme-primary border border-theme rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent text-theme-primary placeholder:text-theme-muted shadow-lg transition-all'
        : 'w-72 px-4 py-2 text-sm bg-theme-secondary border border-theme rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent text-theme-primary placeholder:text-theme-muted shadow-lg transition-all'"
      @input="handleInput"
      @focus="handleFocus"
      @blur="handleBlur"
      @keydown="handleKeydown"
    />
    <svg
      :class="isLanding
        ? 'absolute right-12 top-1/2 -translate-y-1/2 w-6 h-6 text-theme-muted pointer-events-none'
        : 'absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-theme-muted pointer-events-none'"
      fill="none" viewBox="0 0 24 24" stroke="currentColor"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>

    <!-- Search results dropdown -->
    <div
      v-if="showResults && (filteredPersons.length > 0 || showAddPersonOption)"
      :class="isLanding
        ? 'absolute left-8 right-8 top-full mt-2 bg-theme-secondary border border-theme rounded-lg shadow-xl overflow-hidden max-h-80 overflow-y-auto'
        : 'absolute left-0 top-full mt-2 w-80 bg-theme-secondary border border-theme rounded-lg shadow-xl overflow-hidden max-h-80 overflow-y-auto'"
    >
      <!-- Existing matches -->
      <div
        v-for="(p, index) in filteredPersons"
        :key="p.id"
        @mousedown.prevent="handleSelectPerson(p.id!)"
        @mouseenter="highlightIndex = index"
        :class="[
          isLanding
            ? 'search-result px-4 py-2.5 text-sm text-theme-primary cursor-pointer transition-colors flex items-center gap-3'
            : 'search-result px-4 py-2 text-sm text-theme-primary cursor-pointer transition-colors flex items-center gap-2',
          highlightIndex === index ? 'bg-[var(--accent-bg)]/20' : ''
        ]"
      >
        <!-- Profile picture or initials avatar -->
        <div
          :class="[
            isLanding ? 'w-9 h-9 flex-shrink-0' : 'w-7 h-7 flex-shrink-0',
            !showPhotos && getProfilePicture(p.id!) ? 'avatar-loading' : ''
          ]"
          class="rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center"
        >
          <img
            v-if="showPhotos && getProfilePicture(p.id!)"
            :src="getProfilePicture(p.id!)"
            :alt="getDisplayName(p)"
            class="w-full h-full object-cover"
          />
          <span
            v-else
            :class="isLanding ? 'text-xs' : 'text-[10px]'"
            class="font-medium text-theme-muted"
          >
            {{ getInitials(p) }}
          </span>
        </div>
        <!-- Person info -->
        <div class="flex-1 min-w-0">
          <span v-html="highlightMatch(getDisplayName(p))"></span>
          <span v-if="getFamilyNameById(p.familyId)" class="text-theme-muted ml-2">{{ getFamilyNameById(p.familyId) }}</span>
          <span v-if="getPersonOrigin(p)" class="text-theme-muted ml-1">· {{ getPersonOrigin(p) }}</span>
        </div>
      </div>

      <!-- Add new person option -->
      <Transition name="fade-in">
        <div
          v-if="showAddPersonOption"
          @mousedown.prevent="handleAddPerson"
          @mouseenter="highlightIndex = filteredPersons.length"
          :class="[
            isLanding
              ? 'px-4 py-3 text-sm cursor-pointer transition-colors'
              : 'px-4 py-2.5 text-sm cursor-pointer transition-colors',
            filteredPersons.length > 0 ? 'border-t border-theme' : '',
            highlightIndex === filteredPersons.length
              ? 'bg-[var(--accent-bg)]/20'
              : 'bg-[var(--accent-bg)]/10 hover:bg-[var(--accent-bg)]/20'
          ]"
        >
          <span class="flex items-center gap-2 text-[var(--accent-bg)] font-medium">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Add {{ filteredPersons.length > 0 ? 'another ' : '' }}"{{ getSearchNameFormatted }}"
          </span>
          <span v-if="isLanding && filteredPersons.length === 0" class="text-xs text-theme-muted mt-0.5 block">Start a new family tree</span>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.search-result:hover {
  background-color: rgba(128, 128, 128, 0.2);
}

.avatar-loading {
  animation: pulse-loading 1s ease-in-out infinite;
}

@keyframes pulse-loading {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

/* Fade-in transition for add option */
.fade-in-enter-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.fade-in-enter-from {
  opacity: 0;
  transform: translateY(-8px);
}

.fade-in-enter-to {
  opacity: 1;
  transform: translateY(0);
}
</style>
