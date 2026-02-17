import { ref, computed } from 'vue'

// Global state for person selection (singleton pattern)
const selectedPersonId = ref<number | null>(null)

export function usePersonSelection() {
  const showPersonPanel = computed(() => selectedPersonId.value !== null)

  function selectPerson(id: number) {
    selectedPersonId.value = id
  }

  function clearSelection() {
    selectedPersonId.value = null
  }

  function toggleSelection(id: number) {
    if (selectedPersonId.value === id) {
      clearSelection()
    } else {
      selectPerson(id)
    }
  }

  return {
    selectedPersonId,
    showPersonPanel,
    selectPerson,
    clearSelection,
    toggleSelection
  }
}
