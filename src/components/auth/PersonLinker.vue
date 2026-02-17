<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { personRepository } from '../../db/repositories/PersonRepository'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'

const emit = defineEmits<{
  (e: 'linked', personId: number): void
  (e: 'cancel'): void
}>()

const allPersons = ref<Person[]>([])
const searchQuery = ref('')
const selectedPerson = ref<Person | null>(null)
const isLinking = ref(false)

onMounted(async () => {
  allPersons.value = await personRepository.getAll()
})

const filteredPersons = computed(() => {
  if (!searchQuery.value.trim()) return []
  const search = searchQuery.value.toLowerCase()
  return allPersons.value
    .filter((p) => getDisplayName(p).toLowerCase().includes(search))
    .slice(0, 10)
})

const selectPerson = (person: Person) => {
  selectedPerson.value = person
  searchQuery.value = ''
}

const clearSelection = () => {
  selectedPerson.value = null
}

const confirmLink = () => {
  if (!selectedPerson.value?.id) return
  isLinking.value = true
  emit('linked', selectedPerson.value.id)
}
</script>

<template>
  <div class="space-y-4">
    <p class="text-sm text-theme-muted">
      Search for yourself in the family tree to link your account.
    </p>

    <!-- Selected person display -->
    <div
      v-if="selectedPerson"
      class="p-3 border border-[var(--accent-bg)] bg-theme-tertiary"
    >
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm font-medium text-theme-primary">
            {{ getDisplayName(selectedPerson) }}
          </p>
          <p v-if="selectedPerson.birthDate" class="text-xs text-theme-muted">
            Born {{ selectedPerson.birthDate }}
          </p>
        </div>
        <button
          @click="clearSelection"
          class="text-theme-muted hover:text-red-400 transition-colors"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>
    </div>

    <!-- Search input -->
    <div v-else>
      <input
        v-model="searchQuery"
        type="text"
        placeholder="Search by name..."
        class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
      />

      <!-- Search results -->
      <div
        v-if="filteredPersons.length > 0"
        class="mt-2 border border-theme max-h-48 overflow-y-auto"
      >
        <div
          v-for="person in filteredPersons"
          :key="person.id"
          @click="selectPerson(person)"
          class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme last:border-b-0"
        >
          <p class="font-medium">{{ getDisplayName(person) }}</p>
          <p v-if="person.birthDate" class="text-xs text-theme-muted">
            Born {{ person.birthDate }}
          </p>
        </div>
      </div>
      <p v-else-if="searchQuery.length > 0" class="mt-2 text-xs text-theme-muted">
        No matching persons found
      </p>
    </div>

    <!-- Action buttons -->
    <div class="flex gap-2">
      <button
        @click="confirmLink"
        :disabled="!selectedPerson || isLinking"
        class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {{ isLinking ? 'Linking...' : 'Link Account' }}
      </button>
      <button
        @click="$emit('cancel')"
        class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
      >
        Cancel
      </button>
    </div>
  </div>
</template>
