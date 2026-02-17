import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

// All modal types in the app
export type ModalType =
  | 'export'
  | 'import'
  | 'addPerson'
  | 'contribute'
  | 'newFamily'
  | 'addRelationship'
  | 'quickPerson'
  | 'familyConfirmation'
  | 'photoGallery'
  | 'documentDetail'
  | 'documentForm'

// Modal data payloads
export interface ModalData {
  export: void
  import: { fileName: string; data: unknown }
  addPerson: void
  contribute: void
  newFamily: { initialQuery?: string }
  addRelationship: void
  quickPerson: { firstName?: string; lastName?: string; gender?: 'male' | 'female' | null }
  familyConfirmation: { firstName: string; lastName: string; gender: 'male' | 'female'; birthName: string }
  photoGallery: { personId: number }
  documentDetail: { documentId: number }
  documentForm: { documentId?: number }
}

export const useModalStore = defineStore('modal', () => {
  // Currently active modal (only one at a time)
  const activeModal = ref<ModalType | null>(null)

  // Data for the active modal
  const modalData = ref<unknown>(null)

  // Modal history for back navigation
  const modalHistory = ref<{ type: ModalType; data: unknown }[]>([])

  // Menus (can be open alongside modals)
  const showUserMenu = ref(false)
  const showAppMenu = ref(false)

  // Computed
  const isAnyModalOpen = computed(() => activeModal.value !== null)

  const isModalOpen = (type: ModalType) => computed(() => activeModal.value === type)

  // Actions
  function openModal<T extends ModalType>(type: T, data?: ModalData[T]) {
    // Close menus when opening a modal
    showUserMenu.value = false
    showAppMenu.value = false

    // If another modal is open, push to history
    if (activeModal.value !== null) {
      modalHistory.value.push({
        type: activeModal.value,
        data: modalData.value
      })
    }

    activeModal.value = type
    modalData.value = data ?? null
  }

  function closeModal() {
    // If there's history, go back
    if (modalHistory.value.length > 0) {
      const previous = modalHistory.value.pop()!
      activeModal.value = previous.type
      modalData.value = previous.data
    } else {
      activeModal.value = null
      modalData.value = null
    }
  }

  function closeAllModals() {
    activeModal.value = null
    modalData.value = null
    modalHistory.value = []
    showUserMenu.value = false
    showAppMenu.value = false
  }

  function toggleUserMenu() {
    showUserMenu.value = !showUserMenu.value
    if (showUserMenu.value) {
      showAppMenu.value = false
    }
  }

  function toggleAppMenu() {
    showAppMenu.value = !showAppMenu.value
    if (showAppMenu.value) {
      showUserMenu.value = false
    }
  }

  function closeMenus() {
    showUserMenu.value = false
    showAppMenu.value = false
  }

  // Get typed data for a specific modal
  function getModalData<T extends ModalType>(): ModalData[T] | null {
    return modalData.value as ModalData[T] | null
  }

  return {
    // State
    activeModal,
    modalData,
    showUserMenu,
    showAppMenu,

    // Computed
    isAnyModalOpen,
    isModalOpen,

    // Actions
    openModal,
    closeModal,
    closeAllModals,
    toggleUserMenu,
    toggleAppMenu,
    closeMenus,
    getModalData,
  }
})
