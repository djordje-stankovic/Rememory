<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useTheme } from '../../composables/useTheme'
import { usePersonSelection } from '../../composables/usePersonSelection'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { useAuth } from '../../composables/useAuth'
import { personRepository } from '../../db/repositories/PersonRepository'
import { downloadExport, readJsonFile, importData, getDatabaseStats, clearAllData } from '../../db/exportImport'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'

const searchQuery = ref('')
const router = useRouter()
const route = useRoute()
const { isDark, toggleTheme } = useTheme()
const { selectPerson, clearSelection, selectedPersonId } = usePersonSelection()
const { setFamilyById, allFamilies, getFamilyNameById } = useFamilyTree()
const { currentUser, isLoggedIn, logout, initialize } = useAuth()

// User menu state
const showUserMenu = ref(false)

const handleLogout = () => {
  logout()
  showUserMenu.value = false
  router.push('/')
}

const closeUserMenu = () => {
  showUserMenu.value = false
}

// Search state
const persons = ref<Person[]>([])
const showSearchResults = ref(false)
const searchHighlightIndex = ref(0)

// Data management state
const showDataMenu = ref(false)
const isExporting = ref(false)
const isImporting = ref(false)
const stats = ref({ persons: 0, photos: 0, tags: 0, relationships: 0 })
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(async () => {
  await initialize()
  stats.value = await getDatabaseStats()
  persons.value = await personRepository.getAll()
})

// Filtered persons for search
const filteredPersons = computed(() => {
  if (!searchQuery.value.trim()) return []
  const query = searchQuery.value.toLowerCase()
  return persons.value.filter(p => getDisplayName(p).toLowerCase().includes(query)).slice(0, 8)
})

// Show dropdown when typing and reset highlight
watch(searchQuery, (val) => {
  showSearchResults.value = val.trim().length > 0
  searchHighlightIndex.value = 0
})

const handleSelectPerson = async (personId: number) => {
  // Find the person to get their family
  const person = persons.value.find(p => p.id === personId)

  if (person?.familyId) {
    const familyName = getFamilyNameById(person.familyId)

    // Check if this family exists in the tree
    if (familyName && allFamilies.value.includes(familyName)) {
      // If not on family tree view, navigate there first
      if (route.name !== 'home') {
        await router.push({ name: 'home' })
      }

      // Switch to person's family and center on them
      setFamilyById(person.familyId, personId)
    }
  }

  // Also select the person to show their panel
  selectPerson(personId)
  searchQuery.value = ''
  showSearchResults.value = false
}

// Handle keyboard navigation in search
const handleSearchKeydown = (event: KeyboardEvent) => {
  const results = filteredPersons.value

  if (!showSearchResults.value || results.length === 0) {
    if (event.key === 'ArrowDown' && results.length > 0) {
      showSearchResults.value = true
      searchHighlightIndex.value = 0
      event.preventDefault()
    }
    return
  }

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      searchHighlightIndex.value = (searchHighlightIndex.value + 1) % results.length
      break
    case 'ArrowUp':
      event.preventDefault()
      searchHighlightIndex.value = searchHighlightIndex.value <= 0
        ? results.length - 1
        : searchHighlightIndex.value - 1
      break
    case 'Enter':
      event.preventDefault()
      if (searchHighlightIndex.value >= 0 && searchHighlightIndex.value < results.length) {
        handleSelectPerson(results[searchHighlightIndex.value].id!)
      }
      break
    case 'Escape':
      event.preventDefault()
      showSearchResults.value = false
      searchHighlightIndex.value = 0
      break
  }
}

const closeSearchResults = () => {
  showSearchResults.value = false
}

const handleExport = async () => {
  isExporting.value = true
  try {
    await downloadExport()
  } catch (error) {
    console.error('Export failed:', error)
    alert('Export failed. Please try again.')
  } finally {
    isExporting.value = false
    showDataMenu.value = false
  }
}

const triggerImport = () => {
  fileInput.value?.click()
}

const handleFileSelect = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const confirmMsg = stats.value.persons > 0 || stats.value.photos > 0
    ? 'This will replace all existing data. Are you sure you want to continue?'
    : 'Import data from this file?'

  if (!confirm(confirmMsg)) {
    target.value = ''
    return
  }

  isImporting.value = true
  try {
    const data = await readJsonFile(file)
    await importData(data)
    stats.value = await getDatabaseStats()
    persons.value = await personRepository.getAll()
    alert(`Import complete! Imported ${data.persons.length} people, ${data.photos.length} photos, ${data.relationships.length} relationships.`)
    window.location.reload()
  } catch (error: any) {
    console.error('Import failed:', error)
    alert(error.message || 'Import failed. Please check the file format.')
  } finally {
    isImporting.value = false
    target.value = ''
    showDataMenu.value = false
  }
}

const handleClearData = async () => {
  if (stats.value.persons === 0 && stats.value.photos === 0) {
    alert('Database is already empty.')
    return
  }

  if (!confirm('This will permanently delete ALL data. This cannot be undone. Are you sure?')) {
    return
  }

  try {
    await clearAllData()
    stats.value = await getDatabaseStats()
    persons.value = []
    clearSelection()
    alert('All data has been cleared.')
    window.location.reload()
  } catch (error) {
    console.error('Clear failed:', error)
    alert('Failed to clear data.')
  } finally {
    showDataMenu.value = false
  }
}

const closeDataMenu = () => {
  showDataMenu.value = false
}
</script>

<template>
  <header class="flex-shrink-0 border-b border-theme bg-theme-secondary transition-colors z-30">
    <div class="flex items-center justify-between px-6 py-3">
      <router-link to="/" class="no-underline">
        <h1 class="text-2xl font-semibold text-theme-primary tracking-tight" style="font-family: 'Libre Baskerville', serif;">
          rememory
        </h1>
      </router-link>

      <div class="flex items-center gap-4">
        <!-- Search with dropdown -->
        <div class="relative">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search people..."
            class="w-56 px-3 py-1.5 text-sm border border-theme rounded-none focus:outline-none focus:border-theme-strong bg-theme-secondary text-theme-primary placeholder:text-theme-muted transition-colors"
            @focus="showSearchResults = searchQuery.trim().length > 0"
            @keydown="handleSearchKeydown"
          />

          <!-- Click outside to close (rendered first, below dropdown) -->
          <div
            v-if="showSearchResults"
            class="fixed inset-0 z-40"
            @click="closeSearchResults"
          ></div>

          <!-- Search results dropdown (rendered second, above overlay) -->
          <div
            v-if="showSearchResults && filteredPersons.length > 0"
            class="absolute left-0 top-full mt-1 w-full bg-theme-secondary border border-theme shadow-lg z-50 max-h-64 overflow-y-auto"
          >
            <div
              v-for="(p, index) in filteredPersons"
              :key="p.id"
              @mousedown.prevent="handleSelectPerson(p.id!)"
              @mouseenter="searchHighlightIndex = index"
              class="w-full px-3 py-2 text-left text-sm text-theme-primary border-b border-theme last:border-b-0 transition-colors cursor-pointer"
              :class="{
                'bg-[var(--accent-bg)]/20': searchHighlightIndex === index,
                'bg-theme-tertiary': p.id === selectedPersonId && searchHighlightIndex !== index
              }"
            >
              {{ getDisplayName(p) }}
            </div>
          </div>
        </div>

        <nav class="flex items-center gap-4 text-sm">
          <router-link
            to="/gallery"
            class="text-theme-secondary hover:text-theme-primary no-underline transition-colors"
          >
            Gallery
          </router-link>
          <router-link
            to="/documents"
            class="text-theme-secondary hover:text-theme-primary no-underline transition-colors"
          >
            Documents
          </router-link>
          <router-link
            to="/profile-picture"
            class="text-theme-secondary hover:text-theme-primary no-underline transition-colors"
          >
            Profile Pic
          </router-link>
          <router-link
            to="/tag-faces"
            class="px-3 py-1.5 bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 no-underline transition-colors"
          >
            Tag Faces
          </router-link>

          <!-- Data menu -->
          <div class="relative">
            <button
              @click="showDataMenu = !showDataMenu"
              class="p-1.5 text-theme-secondary hover:text-theme-primary transition-colors"
              title="Data management"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
              </svg>
            </button>

            <!-- Dropdown menu -->
            <div
              v-if="showDataMenu"
              class="absolute right-0 top-full mt-2 w-48 bg-theme-secondary border border-theme shadow-lg z-50"
            >
              <div class="px-3 py-2 border-b border-theme text-xs text-theme-muted">
                {{ stats.persons }} people, {{ stats.photos }} photos
              </div>
              <button
                @click="handleExport"
                :disabled="isExporting"
                class="w-full px-3 py-2 text-left text-sm text-theme-secondary hover:bg-theme-tertiary hover:text-theme-primary disabled:opacity-50 transition-colors"
              >
                {{ isExporting ? 'Exporting...' : 'Export Data' }}
              </button>
              <button
                @click="triggerImport"
                :disabled="isImporting"
                class="w-full px-3 py-2 text-left text-sm text-theme-secondary hover:bg-theme-tertiary hover:text-theme-primary disabled:opacity-50 transition-colors"
              >
                {{ isImporting ? 'Importing...' : 'Import Data' }}
              </button>
              <button
                @click="handleClearData"
                class="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-theme-tertiary hover:text-red-300 transition-colors"
              >
                Clear All Data
              </button>
            </div>

            <!-- Click outside to close -->
            <div
              v-if="showDataMenu"
              class="fixed inset-0 z-40"
              @click="closeDataMenu"
            ></div>
          </div>

          <!-- Hidden file input -->
          <input
            ref="fileInput"
            type="file"
            accept=".json"
            class="hidden"
            @change="handleFileSelect"
          />

          <!-- Theme toggle -->
          <button
            @click="toggleTheme"
            class="p-1.5 text-theme-secondary hover:text-theme-primary transition-colors"
            :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
          >
            <svg v-if="isDark" xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            </svg>
          </button>

          <!-- User menu (logged in) -->
          <div v-if="isLoggedIn" class="relative">
            <button
              @click="showUserMenu = !showUserMenu"
              class="flex items-center gap-2 px-3 py-1.5 text-sm text-theme-secondary hover:text-theme-primary transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span class="max-w-24 truncate">{{ currentUser?.displayName }}</span>
            </button>

            <!-- Dropdown menu -->
            <div
              v-if="showUserMenu"
              class="absolute right-0 top-full mt-2 w-48 bg-theme-secondary border border-theme shadow-lg z-50"
            >
              <div class="px-3 py-2 border-b border-theme">
                <p class="text-sm font-medium text-theme-primary truncate">{{ currentUser?.displayName }}</p>
                <p class="text-xs text-theme-muted truncate">{{ currentUser?.email }}</p>
              </div>
              <router-link
                to="/settings"
                @click="showUserMenu = false"
                class="block w-full px-3 py-2 text-left text-sm text-theme-secondary hover:bg-theme-tertiary hover:text-theme-primary transition-colors no-underline"
              >
                Settings
              </router-link>
              <button
                @click="handleLogout"
                class="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-theme-tertiary transition-colors"
              >
                Sign Out
              </button>
            </div>

            <!-- Click outside to close -->
            <div
              v-if="showUserMenu"
              class="fixed inset-0 z-40"
              @click="closeUserMenu"
            ></div>
          </div>

          <!-- Login button (guest) -->
          <router-link
            v-else
            to="/login"
            class="px-3 py-1.5 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors no-underline"
          >
            Sign In
          </router-link>
        </nav>
      </div>
    </div>
  </header>
</template>
