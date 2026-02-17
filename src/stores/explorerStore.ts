import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Person, Relationship } from '../types'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { getDatabaseStats } from '../db/exportImport'
import { useSmartSearch } from '../composables/useSmartSearch'

export type ViewMode = 'tree' | 'map' | 'gallery' | 'cosmic'

export const useExplorerStore = defineStore('explorer', () => {
  // ==================== VIEW MODE ====================
  const activeView = ref<ViewMode>('tree')

  const isTreeView = computed(() => activeView.value === 'tree')
  const isMapView = computed(() => activeView.value === 'map')
  const isGalleryView = computed(() => activeView.value === 'gallery')
  const isCosmicView = computed(() => activeView.value === 'cosmic')

  function setView(view: ViewMode) {
    activeView.value = view
  }

  // ==================== MODAL STATE ====================
  const showUserMenu = ref(false)
  const showAppMenu = ref(false)
  const showExportModal = ref(false)
  const showImportModal = ref(false)
  const showAddPersonModal = ref(false)
  const showContributeModal = ref(false)
  const showNewFamilyForm = ref(false)
  const showAddRelationship = ref(false)

  function closeAllModals() {
    showUserMenu.value = false
    showAppMenu.value = false
    showExportModal.value = false
    showImportModal.value = false
    showAddPersonModal.value = false
    showContributeModal.value = false
    showNewFamilyForm.value = false
    showAddRelationship.value = false
  }

  function openExportModal() {
    showExportModal.value = true
    showAppMenu.value = false
  }

  function openAddPersonModal() {
    showAddPersonModal.value = true
    showAppMenu.value = false
  }

  // ==================== SEARCH STATE ====================
  const searchQuery = ref('')
  const showSearchResults = ref(false)
  const searchPersons = ref<Person[]>([])
  const searchRelationships = ref<Relationship[]>([])

  async function loadSearchPersons() {
    const [persons, relationships] = await Promise.all([
      personRepository.getAll(),
      relationshipRepository.getAll(),
    ])
    searchPersons.value = persons
    searchRelationships.value = relationships

    const { rebuildIndex } = useSmartSearch()
    rebuildIndex(persons, relationships)
  }

  // Refresh all search data (call after import/data changes)
  async function refreshSearchData() {
    await loadSearchPersons()
    await loadStats()
  }

  function clearSearch() {
    searchQuery.value = ''
    showSearchResults.value = false
  }

  // ==================== EXPORT/IMPORT STATE ====================
  const isExporting = ref(false)
  const isImporting = ref(false)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pendingImportData = ref<any>(null)
  const pendingImportFileName = ref<string | null>(null)

  function setPendingImport(fileName: string, data: unknown) {
    pendingImportFileName.value = fileName
    pendingImportData.value = data
    showImportModal.value = true
  }

  function clearPendingImport() {
    pendingImportData.value = null
    pendingImportFileName.value = null
    showImportModal.value = false
  }

  // ==================== DATABASE STATS ====================
  const stats = ref({ persons: 0, photos: 0, tags: 0, relationships: 0 })

  async function loadStats() {
    stats.value = await getDatabaseStats()
  }

  // ==================== INITIALIZATION ====================
  async function initialize() {
    await Promise.all([
      loadSearchPersons(),
      loadStats()
    ])
  }

  return {
    // View mode
    activeView,
    isTreeView,
    isMapView,
    isGalleryView,
    isCosmicView,
    setView,

    // Modals
    showUserMenu,
    showAppMenu,
    showExportModal,
    showImportModal,
    showAddPersonModal,
    showContributeModal,
    showNewFamilyForm,
    showAddRelationship,
    closeAllModals,
    openExportModal,
    openAddPersonModal,

    // Search
    searchQuery,
    showSearchResults,
    searchPersons,
    loadSearchPersons,
    refreshSearchData,
    clearSearch,

    // Export/Import
    isExporting,
    isImporting,
    pendingImportData,
    pendingImportFileName,
    setPendingImport,
    clearPendingImport,

    // Stats
    stats,
    loadStats,

    // Initialization
    initialize,
  }
})
