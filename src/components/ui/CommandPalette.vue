<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useSmartSearch } from '../../composables/useSmartSearch'
import { useModalStore } from '../../stores/modalStore'
import type { Person } from '../../types'

const props = defineProps<{
  persons: Person[]
  profilePictures: Map<number, string>
  getFamilyNameById: (id: number) => string | undefined
}>()

const emit = defineEmits<{
  (e: 'select-person', personId: number): void
  (e: 'add-person', name: string): void
  (e: 'navigate', route: string): void
}>()

const router = useRouter()
const modalStore = useModalStore()
const { search } = useSmartSearch()

const isOpen = ref(false)
const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const selectedIndex = ref(0)

// Command categories
interface Command {
  id: string
  label: string
  description?: string
  icon: string
  category: 'action' | 'navigation' | 'person'
  action: () => void
}

const staticCommands: Command[] = [
  {
    id: 'add-person',
    label: 'Add Person',
    description: 'Create a new family member',
    icon: '👤',
    category: 'action',
    action: () => {
      modalStore.openModal('addPerson')
      close()
    }
  },
  {
    id: 'upload-photo',
    label: 'Upload Photo',
    description: 'Add photos to your family archive',
    icon: '📷',
    category: 'action',
    action: () => {
      modalStore.openModal('contribute')
      close()
    }
  },
  {
    id: 'create-family',
    label: 'Create Family',
    description: 'Start a new family tree',
    icon: '🌳',
    category: 'action',
    action: () => {
      modalStore.openModal('newFamily', { initialQuery: '' })
      close()
    }
  },
  {
    id: 'export-data',
    label: 'Export Data',
    description: 'Download your family data',
    icon: '📤',
    category: 'action',
    action: () => {
      modalStore.openModal('export')
      close()
    }
  },
  {
    id: 'nav-documents',
    label: 'Documents',
    description: 'View family documents and artifacts',
    icon: '📄',
    category: 'navigation',
    action: () => {
      router.push('/documents')
      close()
    }
  },
  {
    id: 'nav-settings',
    label: 'Settings',
    description: 'App preferences and account',
    icon: '⚙️',
    category: 'navigation',
    action: () => {
      router.push('/settings')
      close()
    }
  }
]

// Search results
const searchResults = computed(() => {
  if (!query.value.trim()) {
    return staticCommands.slice(0, 6)
  }

  const q = query.value.toLowerCase()

  // Filter static commands
  const matchingCommands = staticCommands.filter(cmd =>
    cmd.label.toLowerCase().includes(q) ||
    cmd.description?.toLowerCase().includes(q)
  )

  // Search persons - search returns ScoredPerson[] with .person property
  const personResults = search(query.value, props.persons, 6).map(scored => ({
    id: `person-${scored.person.id}`,
    label: `${scored.person.firstName} ${scored.person.lastName}`,
    description: props.getFamilyNameById(scored.person.familyId || 0) || 'No family',
    icon: '👤',
    category: 'person' as const,
    personId: scored.person.id,
    action: () => {
      emit('select-person', scored.person.id!)
      close()
    }
  }))

  // Combine results
  const results = [...matchingCommands, ...personResults]

  // If no results and query looks like a name, offer to add
  if (results.length === 0 && query.value.trim().length > 1) {
    return [{
      id: 'add-new',
      label: `Add "${query.value}"`,
      description: 'Create a new person with this name',
      icon: '➕',
      category: 'action' as const,
      action: () => {
        emit('add-person', query.value)
        close()
      }
    }]
  }

  return results.slice(0, 10)
})

// Reset selection when results change
watch(searchResults, () => {
  selectedIndex.value = 0
})

// Keyboard navigation
function handleKeydown(e: KeyboardEvent) {
  if (!isOpen.value) return

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      selectedIndex.value = Math.min(selectedIndex.value + 1, searchResults.value.length - 1)
      break
    case 'ArrowUp':
      e.preventDefault()
      selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
      break
    case 'Enter':
      e.preventDefault()
      if (searchResults.value[selectedIndex.value]) {
        searchResults.value[selectedIndex.value].action()
      }
      break
    case 'Escape':
      e.preventDefault()
      close()
      break
  }
}

// Global keyboard shortcut
function handleGlobalKeydown(e: KeyboardEvent) {
  // Ctrl+K or Cmd+K
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    toggle()
  }
}

function open() {
  isOpen.value = true
  query.value = ''
  selectedIndex.value = 0
  nextTick(() => {
    inputRef.value?.focus()
  })
}

function close() {
  isOpen.value = false
  query.value = ''
}

function toggle() {
  if (isOpen.value) {
    close()
  } else {
    open()
  }
}

// Expose open method for external use
defineExpose({ open, close, toggle })

onMounted(() => {
  document.addEventListener('keydown', handleGlobalKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleGlobalKeydown)
})

const getCategoryLabel = (category: string) => {
  switch (category) {
    case 'action': return 'Actions'
    case 'navigation': return 'Navigation'
    case 'person': return 'People'
    default: return ''
  }
}
</script>

<template>
  <Teleport to="body">
    <!-- Backdrop -->
    <Transition name="fade">
      <div
        v-if="isOpen"
        class="fixed inset-0 bg-black/50 z-[9998]"
        @click="close"
      ></div>
    </Transition>

    <!-- Palette -->
    <Transition name="scale">
      <div
        v-if="isOpen"
        class="fixed top-[20%] left-1/2 -translate-x-1/2 w-full max-w-lg z-[9999]"
        @keydown="handleKeydown"
      >
        <div class="bg-theme-secondary border border-theme rounded-xl shadow-2xl overflow-hidden">
          <!-- Search Input -->
          <div class="flex items-center gap-3 px-4 py-3 border-b border-theme">
            <svg class="w-5 h-5 text-theme-muted flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>
            </svg>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              placeholder="Search people, commands..."
              class="flex-1 bg-transparent text-theme-primary placeholder-theme-muted outline-none"
            />
            <kbd class="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs text-theme-muted bg-theme-tertiary rounded">
              ESC
            </kbd>
          </div>

          <!-- Results -->
          <div class="max-h-80 overflow-y-auto">
            <div v-if="searchResults.length === 0" class="px-4 py-8 text-center text-theme-muted">
              No results found
            </div>

            <div v-else class="py-2">
              <template v-for="(result, index) in searchResults" :key="result.id">
                <!-- Category header -->
                <div
                  v-if="index === 0 || searchResults[index - 1]?.category !== result.category"
                  class="px-4 py-1 text-xs font-medium text-theme-muted uppercase tracking-wider"
                >
                  {{ getCategoryLabel(result.category) }}
                </div>

                <!-- Result item -->
                <button
                  @click="result.action"
                  @mouseenter="selectedIndex = index"
                  :class="[
                    'w-full flex items-center gap-3 px-4 py-2 text-left transition-colors',
                    selectedIndex === index ? 'bg-theme-tertiary' : 'hover:bg-theme-tertiary/50'
                  ]"
                >
                  <span class="text-lg flex-shrink-0">{{ result.icon }}</span>
                  <div class="flex-1 min-w-0">
                    <div class="text-theme-primary font-medium truncate">{{ result.label }}</div>
                    <div v-if="result.description" class="text-sm text-theme-muted truncate">
                      {{ result.description }}
                    </div>
                  </div>
                  <svg
                    v-if="selectedIndex === index"
                    class="w-4 h-4 text-theme-muted flex-shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
                  </svg>
                </button>
              </template>
            </div>
          </div>

          <!-- Footer -->
          <div class="flex items-center justify-between px-4 py-2 border-t border-theme bg-theme-tertiary/50 text-xs text-theme-muted">
            <div class="flex items-center gap-4">
              <span class="flex items-center gap-1">
                <kbd class="px-1.5 py-0.5 bg-theme-secondary rounded">↑</kbd>
                <kbd class="px-1.5 py-0.5 bg-theme-secondary rounded">↓</kbd>
                Navigate
              </span>
              <span class="flex items-center gap-1">
                <kbd class="px-1.5 py-0.5 bg-theme-secondary rounded">↵</kbd>
                Select
              </span>
            </div>
            <span class="flex items-center gap-1">
              <kbd class="px-1.5 py-0.5 bg-theme-secondary rounded">Ctrl</kbd>
              <kbd class="px-1.5 py-0.5 bg-theme-secondary rounded">K</kbd>
              Toggle
            </span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.15s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.scale-enter-active,
.scale-leave-active {
  transition: all 0.15s ease;
}

.scale-enter-from,
.scale-leave-to {
  opacity: 0;
  transform: translate(-50%, 0) scale(0.95);
}
</style>
