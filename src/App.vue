<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import PersonDetailPanel from './components/person/PersonDetailPanel.vue'
import EditPersonModal from './components/person/EditPersonModal.vue'
import ContributeImageModal from './components/contribute/ContributeImageModal.vue'
import ToastContainer from './components/ui/ToastContainer.vue'
import { useTheme } from './composables/useTheme'
import { usePersonSelection } from './composables/usePersonSelection'
import { useFamilyTree } from './composables/useFamilyTree'
import { useModalStore } from './stores/modalStore'
import type { Person } from './types'

// Initialize theme on app load
useTheme()

const route = useRoute()
const { selectedPersonId, clearSelection, selectPerson } = usePersonSelection()
const { refresh } = useFamilyTree()
const modalStore = useModalStore()

// Edit person modal state
const showEditPersonModal = ref(false)
const editingPerson = ref<Person | null>(null)

// Contribute image modal state
const showContributeModal = ref(false)
const contributePersonId = ref<number | null>(null)

// Handle edit person from sidebar
function handleEditPerson(person: Person) {
  editingPerson.value = person
  showEditPersonModal.value = true
  // Close sidebar so it doesn't stay behind the modal
  clearSelection()
}

// Handle edit person saved
async function handleEditPersonSaved(updatedPerson: Person) {
  showEditPersonModal.value = false
  editingPerson.value = null

  // Refresh to update the tree
  await refresh()

  // Re-select the person to force sidebar reload with updated data
  if (updatedPerson.id && selectedPersonId.value === updatedPerson.id) {
    const personId = selectedPersonId.value
    clearSelection()
    // Small delay to allow clearSelection to take effect, then re-select
    setTimeout(() => {
      selectPerson(personId)
    }, 50)
  }
}

// Handle edit person modal close
function handleEditPersonClose() {
  showEditPersonModal.value = false
  editingPerson.value = null
}

// Handle add photo from sidebar
function handleAddPhoto(personId: number) {
  contributePersonId.value = personId
  showContributeModal.value = true
  // Don't close sidebar - modal will be on top
}

// Handle photo saved
async function handlePhotoSaved() {
  showContributeModal.value = false
  contributePersonId.value = null
  // Refresh tree to update any profile pictures
  await refresh()
  // Re-select to reload sidebar photos
  if (selectedPersonId.value) {
    const personId = selectedPersonId.value
    clearSelection()
    setTimeout(() => {
      selectPerson(personId)
    }, 50)
  }
}

// Panel resize state
const MIN_PANEL_WIDTH = 320
const MAX_PANEL_WIDTH_RATIO = 0.7
const DEFAULT_PANEL_WIDTH = 480
const panelWidth = ref(DEFAULT_PANEL_WIDTH)

// Load persisted width
const savedPanelWidth = localStorage.getItem('rememory-panel-width')
if (savedPanelWidth) {
  const parsed = parseInt(savedPanelWidth)
  if (!isNaN(parsed) && parsed >= MIN_PANEL_WIDTH) {
    panelWidth.value = parsed
  }
}

const isResizing = ref(false)

function startResize(e: MouseEvent) {
  e.preventDefault()
  isResizing.value = true
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'

  const onMouseMove = (moveEvent: MouseEvent) => {
    const maxWidth = window.innerWidth * MAX_PANEL_WIDTH_RATIO
    panelWidth.value = Math.max(MIN_PANEL_WIDTH, Math.min(maxWidth, moveEvent.clientX))
  }

  const onMouseUp = () => {
    isResizing.value = false
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    localStorage.setItem('rememory-panel-width', String(Math.round(panelWidth.value)))
    document.removeEventListener('mousemove', onMouseMove)
    document.removeEventListener('mouseup', onMouseUp)
  }

  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

// Global escape key handler
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // First try to close modals
    if (modalStore.isAnyModalOpen) {
      modalStore.closeModal()
      return
    }
    // Then close side panel
    if (selectedPersonId.value) {
      clearSelection()
    }
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <!-- Toast notifications (global) -->
  <ToastContainer />

  <!-- Landing Page: No App Shell -->
  <div v-if="route.meta.isLanding">
    <router-view />
  </div>

  <!-- App Shell: Fixed height, side panels, etc. -->
  <div v-else class="h-screen bg-theme-primary overflow-hidden">
    <!-- Main content area - full screen -->
    <main class="h-full w-full relative">
      <router-view />

      <!-- Side panel - overlays on left side (Google Maps style) -->
      <!-- Resizable on desktop, full width on mobile -->
      <!-- Hidden in builder mode (/builder route) -->
      <Transition name="slide-left">
        <div
          v-if="selectedPersonId && route.path !== '/builder'"
          class="absolute left-0 top-0 bottom-0 z-[1001] flex panel-container"
          :class="isResizing ? 'select-none' : ''"
          :style="{ width: panelWidth + 'px', maxWidth: '100%' }"
        >
          <PersonDetailPanel
            :person-id="selectedPersonId"
            @close="clearSelection"
            @edit-person="handleEditPerson"
            @add-photo="handleAddPhoto"
            class="flex-1 shadow-2xl min-w-0"
          />
          <!-- Resize handle -->
          <div
            class="hidden md:flex w-2 cursor-col-resize items-center justify-center shrink-0 group transition-colors"
            :class="isResizing ? 'bg-[var(--accent-bg)]/20' : 'hover:bg-[var(--accent-bg)]/10'"
            @mousedown="startResize"
          >
            <div
              class="w-0.5 h-10 rounded-full transition-colors"
              :class="isResizing ? 'bg-[var(--accent-bg)]' : 'bg-[var(--border-color)] group-hover:bg-[var(--accent-bg)]'"
            ></div>
          </div>
        </div>
      </Transition>

      <!-- Edit Person Modal (opened from sidebar) -->
      <EditPersonModal
        :show="showEditPersonModal"
        :person="editingPerson"
        @saved="handleEditPersonSaved"
        @close="handleEditPersonClose"
      />

      <!-- Contribute Image Modal (opened from sidebar, independent of sidebar) -->
      <ContributeImageModal
        :show="showContributeModal"
        :initial-person-id="contributePersonId ?? undefined"
        @update:show="showContributeModal = $event"
        @saved="handlePhotoSaved"
      />

      <!-- Mobile backdrop for side panel -->
      <Transition name="fade">
        <div
          v-if="selectedPersonId && route.path !== '/builder'"
          class="absolute inset-0 bg-black/30 z-[1000] md:hidden"
          @click="clearSelection"
        ></div>
      </Transition>
    </main>
  </div>
</template>

<style>
/* Slide from left animation */
.slide-left-enter-active,
.slide-left-leave-active {
  transition: transform 0.3s ease;
}

.slide-left-enter-from,
.slide-left-leave-to {
  transform: translateX(-100%);
}

/* Fade animation */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
