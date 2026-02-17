<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import 'leaflet/dist/leaflet.css'
import { useFamilyTree } from '../composables/useFamilyTree'
import { usePersonSelection } from '../composables/usePersonSelection'
import { useTheme } from '../composables/useTheme'
import { useMapView } from '../composables/useMapView'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { useTreeRenderer } from '../composables/useTreeRenderer'
import { useAppearance } from '../composables/useAppearance'
import { useMapRenderer } from '../composables/useMapRenderer'
import { downloadExport, readJsonFile, importData, clearAllData } from '../db/exportImport'
// faceService is dynamically imported when needed to avoid loading ML libraries
import type { RelationshipType, Family, Person } from '../types'
import AddPersonModal from '../components/person/AddPersonModal.vue'
import EditPersonModal from '../components/person/EditPersonModal.vue'
import TreeBuilderOverlay from '../components/tree/TreeBuilderOverlay.vue'
import TreeBuilderForm from '../components/tree/TreeBuilderForm.vue'
import FamilySelector from '../components/tree/FamilySelector.vue'
import FamilyGalleryView from '../components/gallery/FamilyGalleryView.vue'
import ContributeImageModal from '../components/contribute/ContributeImageModal.vue'
import ExplorerZoomControls from '../components/explorer/ExplorerZoomControls.vue'
import ExplorerViewToggles from '../components/explorer/ExplorerViewToggles.vue'
import ExplorerAppMenu from '../components/explorer/ExplorerAppMenu.vue'
import ExplorerBuilderToolbar from '../components/explorer/ExplorerBuilderToolbar.vue'
import NewFamilyModal from '../components/explorer/NewFamilyModal.vue'
import ExplorerSearchBar from '../components/explorer/ExplorerSearchBar.vue'
import ExplorerLandingPage from '../components/explorer/ExplorerLandingPage.vue'
import MapSearchBar from '../components/map/MapSearchBar.vue'
import QuickPersonForm from '../components/tree/QuickPersonForm.vue'
import FamilyConfirmationForm from '../components/tree/FamilyConfirmationForm.vue'
import { useNameAutocorrect, parseNameSimple, type ParsedName } from '../composables/useNameAutocorrect'
import { personRepository } from '../db/repositories/PersonRepository'
import { familyRepository } from '../db/repositories/FamilyRepository'
import ExportModal from '../components/explorer/ExportModal.vue'
import ImportModal from '../components/explorer/ImportModal.vue'
import AddRelationshipModal from '../components/explorer/AddRelationshipModal.vue'
import CommandPalette from '../components/ui/CommandPalette.vue'
import ContextMenu from '../components/ui/ContextMenu.vue'
import QuickAddRelativeForm from '../components/tree/QuickAddRelativeForm.vue'
import OnboardingTooltip from '../components/ui/OnboardingTooltip.vue'
import TimelineMapView from '../components/map/TimelineMapView.vue'
import { useTreeBuilder } from '../composables/useTreeBuilder'
import { useOnboarding } from '../composables/useOnboarding'
import { ensureHistoricalFamilies } from '../db/seedHistoricalFamilies'

type RelativeType = 'child' | 'parent' | 'spouse' | 'sibling'
import { useGalleryView } from '../composables/useGalleryView'
import { useCosmicRendererV2 } from '../composables/useCosmicRendererV2'
import { useExplorerStore } from '../stores/explorerStore'
// import { useToastStore } from '../stores/toastStore' // Available if needed
import { storeToRefs } from 'pinia'

const { isDark, toggleTheme } = useTheme()
const { useCurvedLines } = useAppearance()

// Explorer store
const explorerStore = useExplorerStore()
const {
  showUserMenu,
  showAppMenu,
  showExportModal,
  showImportModal,
  showAddPersonModal,
  showContributeModal,
  showNewFamilyForm,
  showAddRelationship,
  searchQuery,
  showSearchResults,
  searchPersons,
  isExporting,
  isImporting,
  pendingImportData,
  pendingImportFileName,
  stats,
} = storeToRefs(explorerStore)

// Auth
import { useAuth } from '../composables/useAuth'
const { currentUser, currentPerson, isLoggedIn, logout, initialize, canEditFamily, primaryFamilyId } = useAuth()

const handleLogout = () => {
  logout()
  showUserMenu.value = false
}

// Initialize auth on mount
onMounted(async () => {
  await initialize()
})

// Onboarding
const {
  showStep: showOnboardingStep,
  completeStep: completeOnboardingStep,
  isStepCompleted: isOnboardingStepCompleted,
  currentStep: currentOnboardingStep,
  isVisible: isOnboardingVisible
} = useOnboarding()

const { selectPerson: openPersonPanel, showPersonPanel, selectedPersonId, clearSelection } = usePersonSelection()
const {
  currentFamilyName,
  currentFamilyId,
  allFamilies,
  allFamiliesData,
  treeData,
  isLoading,
  allPersons,
  allRelationships,
  treePersons,
  loadData,
  setFamily,
  setFamilyById,
  setRootPerson,
  createNewFamily,
  clearFamily,
  refresh,
  focusPersonId,
  profilePictures,
  getFamilyNameById
} = useFamilyTree()

const svgContainer = ref<HTMLDivElement | null>(null)
const mapContainer = ref<HTMLDivElement | null>(null)
const cosmicContainer = ref<HTMLDivElement | null>(null)

// Context menu state
const showContextMenu = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)
const contextMenuPersonId = ref<number | null>(null)
const contextMenuPerson = ref<Person | null>(null)

// Edit person modal state
const showEditPersonModal = ref(false)
const editingPerson = ref<Person | null>(null)

// Quick add relative form state
const showQuickAddRelative = ref(false)
const quickAddRelationType = ref<RelativeType | null>(null)

// Check if user can edit current family
const canEditCurrentFamily = computed(() => {
  return canEditFamily(currentFamilyId.value)
})

// Check if current family is user's primary family
const isOwnFamily = computed(() => {
  return currentFamilyId.value !== null && currentFamilyId.value === primaryFamilyId.value
})

// Context menu items - dynamic based on permissions
const contextMenuItems = computed(() => {
  const items = []

  // Add editing options only if user can edit this family
  if (canEditCurrentFamily.value) {
    items.push(
      { id: 'add-child', label: 'Add Child', icon: 'add-child' },
      { id: 'add-parent', label: 'Add Parent', icon: 'add-parent' },
      { id: 'add-spouse', label: 'Add Spouse', icon: 'add-spouse' },
      { id: 'add-sibling', label: 'Add Sibling', icon: 'add-sibling' },
      { id: 'separator-1', label: '', separator: true },
      { id: 'edit', label: 'Edit Person', icon: 'edit' },
      { id: 'separator-2', label: '', separator: true },
      { id: 'delete', label: 'Delete Person', icon: 'delete' },
    )
  }

  // View is always available
  items.push({ id: 'view', label: 'View Details', icon: 'view' })

  return items
})

// Delete confirmation state
const showDeleteConfirm = ref(false)
const personToDelete = ref<Person | null>(null)

// Family objects for cosmic view (includes id and name, not just names)
const familyObjects = ref<Family[]>([])

async function loadFamilyObjects() {
  familyObjects.value = await familyRepository.getAll()
}

// Map view composable
const {
  isMapViewActive,
  isGeocoding,
  geocodedLocations,
  geocodingProgress,
  geocodePersons,
  activateMapView,
  deactivateMapView,
  setMapInstance,
  calculateBounds,
  zoomToPersons
} = useMapView()

// Gallery view composable
const {
  isGalleryViewActive,
  isLoadingPhotos,
  activateGalleryView,
  deactivateGalleryView
} = useGalleryView()

// Cosmic view state
const isCosmicViewActive = ref(false)

// Timeline map state
const showTimelineMap = ref(false)

// Cosmic renderer composable
const {
  initialize: initializeCosmic,
  cleanup: cleanupCosmic,
  zoomIn: cosmicZoomIn,
  zoomOut: cosmicZoomOut,
  resetZoom: cosmicResetZoom,
  viewDepth: cosmicViewDepth,
  toggleDepth: cosmicToggleDepth,
} = useCosmicRendererV2({
  container: cosmicContainer,
  allPersons,
  allRelationships,
  allFamilies: familyObjects,
  currentFamilyId,
  profilePictures,
  isDark,
  onFamilyClick: (familyId: number) => {
    // Switch to that family's tree view
    setFamilyById(familyId)
    toggleCosmicView() // Exit cosmic view to see the tree
  },
  onFamilySelect: (familyId: number) => {
    // Switch family while staying in cosmic view
    setFamilyById(familyId)
  }
})

// Tree builder (moved up for tree renderer dependency)
const {
  isBuilderMode,
  activeTool,
  isTargetingMode,
  isNewFamilyMode,
  pendingNode,
  enterBuilderMode,
  exitBuilderMode,
  enterNewFamilyMode,
  setActiveTool,
  startNodeCreation,
  startNodeCreationFromExisting,
  startChildCreationFromMarriage,
  startEditingPerson,
  addConnection
} = useTreeBuilder()

// Computed property to check if tree has persons (for reactive empty state detection)
const hasTreePersons = computed(() => {
  if (!treeData.value) return false
  return treeData.value.personNodes.size > 0
})

// Handle family tag click - navigate to that family with smooth transition
const handleFamilyTagClick = (familyName: string, personId: number, _event: Event) => {
  setFamily(familyName, personId)
}

// Tree renderer composable
const {
  currentTransform,
  render: renderTree,
  zoomIn: treeZoomIn,
  zoomOut: treeZoomOut,
  resetZoom: treeResetZoom,
  panToPersonNode,
  updateSelectionHalo,
  applyTransform: applyTreeTransform,
  isReady: isTreeReady,
  updateStarColors: updateTreeStarColors,
} = useTreeRenderer({
  container: svgContainer,
  treeData,
  profilePictures,
  selectedPersonId,
  isBuilderMode,
  focusPersonId,
  showPersonPanel,
  isDark,
  getFamilyNameById,
  onNodeClick: (personId: number) => {
    openPersonPanel(personId)
    panToPersonNode(personId)
  },
  onNodeRightClick: (personId: number, x: number, y: number) => {
    // Find the person object
    const person = allPersons.value.find(p => p.id === personId)
    if (person) {
      contextMenuPersonId.value = personId
      contextMenuPerson.value = person
      contextMenuX.value = x
      contextMenuY.value = y
      showContextMenu.value = true
    }
  },
  onFamilyTagClick: handleFamilyTagClick,
})

// Map renderer composable
const {
  initialize: initializeMap,
  cleanup: cleanupMap,
  updateThemeTiles: updateMapThemeTiles,
  zoomIn: mapZoomIn,
  zoomOut: mapZoomOut,
  resetZoom: mapResetZoom,
} = useMapRenderer({
  mapContainer,
  allPersons: treePersons,
  allRelationships,
  profilePictures,
  isDark,
  geocodedLocations,
  geocodePersons,
  calculateBounds,
  setMapInstance,
  onNodeClick: (personId: number) => {
    openPersonPanel(personId)
  },
})

// File input ref
const fileInput = ref<HTMLInputElement | null>(null)

// New family modal state (local to component)
const familyModalInitialQuery = ref('')

// SVG dimensions for builder overlay
const svgDimensions = ref({ width: 0, height: 0 })

let resizeObserver: ResizeObserver | null = null

// Handle person selection from search
const handleSelectPerson = async (personId: number) => {
  const person = searchPersons.value.find(p => p.id === personId)

  if (person?.familyId) {
    let familyName = getFamilyNameById(person.familyId)

    // If family not found in current data, refresh and try again
    if (!familyName || !allFamilies.value.includes(familyName)) {
      console.log('[Explorer] Family not found, refreshing data...')
      await refresh()  // Refresh useFamilyTree data
      familyName = getFamilyNameById(person.familyId)
    }

    // Now set the family (should work after refresh)
    if (familyName) {
      setFamilyById(person.familyId, personId)
    }
  }

  openPersonPanel(personId)
  panToPersonNode(personId)
}

// Handle location selection from map search
const handleSelectLocation = (location: string, personIds: number[]) => {
  console.log('[Explorer] Selected location:', location, 'with', personIds.length, 'people')
  // Zoom map to show all people at this location
  zoomToPersons(personIds)
}

// Quick person form state (for adding from search)
const { parseFullName, isLoading: isParsingName } = useNameAutocorrect()
const showQuickPersonForm = ref(false)
const quickPersonData = ref<ParsedName | null>(null)

// Handle adding a new person from search
const handleAddPersonFromSearch = async (name: string) => {
  console.log('[Explorer] Add person from search:', name)

  // 1. Immediately show form with simple parsed data
  const simpleParsed = parseNameSimple(name)
  quickPersonData.value = simpleParsed
  showQuickPersonForm.value = true
  console.log('[Explorer] Showing form immediately with:', simpleParsed)

  // 2. Run LLM in background to get corrections
  const llmParsed = await parseFullName(name)
  console.log('[Explorer] LLM result:', llmParsed)

  if (llmParsed && showQuickPersonForm.value) {
    // Update the data - the form will react to prop changes
    quickPersonData.value = llmParsed
  }
}

// Data passed from quick form to family confirmation
const pendingPersonData = ref<{
  firstName: string
  lastName: string
  gender: 'male' | 'female'
  birthName: string
} | null>(null)

// Family confirmation form state
const showFamilyConfirmation = ref(false)

// Handle quick form next step
const handleQuickPersonNext = (data: { firstName: string; lastName: string; gender: 'male' | 'female'; birthName: string }) => {
  console.log('[Explorer] Quick form next step:', data)
  showQuickPersonForm.value = false

  // Store the data for the family confirmation form
  pendingPersonData.value = data

  // Open the family confirmation form
  showFamilyConfirmation.value = true
}

// Handle family confirmation form events
const handleFamilyConfirmationBack = () => {
  showFamilyConfirmation.value = false
  // Re-open quick form with the saved data
  if (pendingPersonData.value) {
    quickPersonData.value = {
      firstName: pendingPersonData.value.firstName,
      lastName: pendingPersonData.value.lastName,
      gender: pendingPersonData.value.gender,
      firstNameNeedsReview: false,
      lastNameNeedsReview: false,
      genderNeedsReview: false
    }
    showQuickPersonForm.value = true
  }
}

const handleFamilyConfirmationCancel = () => {
  showFamilyConfirmation.value = false
  pendingPersonData.value = null
  quickPersonData.value = null
}

const handleFamilyConfirmationConfirm = async (data: {
  firstName: string
  lastName: string
  gender: 'male' | 'female'
  familyId: number | undefined
  familyName: string
}) => {
  console.log('[Explorer] Family confirmation confirmed:', data)

  try {
    let familyId = data.familyId

    // Create new family if needed
    if (familyId === undefined && data.familyName) {
      familyId = await familyRepository.create({
        name: data.familyName
      })
      console.log('[Explorer] Created new family with ID:', familyId)
    }

    // Create the person
    const personId = await personRepository.create({
      firstName: data.firstName,
      lastName: data.lastName,
      gender: data.gender,
      familyId: familyId,
      bio: '',
      anecdotes: []
    })
    console.log('[Explorer] Created new person with ID:', personId)

    // Close forms and cleanup
    showFamilyConfirmation.value = false
    pendingPersonData.value = null
    quickPersonData.value = null

    // Refresh data
    await refresh()
    await explorerStore.loadSearchPersons()

    // Switch to the family
    if (familyId) {
      setFamilyById(familyId, personId)
    }

    // Wait for tree to render, then enter builder mode and edit the person
    await nextTick()
    setTimeout(() => {
      enterBuilderMode()
      startEditingPerson(personId)
    }, 200)

  } catch (error) {
    console.error('[Explorer] Failed to create person:', error)
    alert('Failed to create person. Please try again.')
  }
}

const handleQuickPersonCancel = () => {
  showQuickPersonForm.value = false
  quickPersonData.value = null
}

// Add person modal handlers
const openAddPersonModal = () => {
  explorerStore.openAddPersonModal()
}

const handlePersonSaved = async (personId: number) => {
  showAddPersonModal.value = false
  await refresh()
  // Reload search persons via store
  await explorerStore.loadSearchPersons()
  // Select the new person
  openPersonPanel(personId)
}

// Tree builder handlers
const toggleBuilderMode = async () => {
  if (isBuilderMode.value) {
    exitBuilderMode()
    // Re-render tree after exiting builder mode to ensure all nodes are visible
    await refresh()
    await nextTick()
    if (treeData.value && svgContainer.value) {
      renderTree()
    }
  } else {
    // Close person panel when entering builder mode
    clearSelection()
    enterBuilderMode()
  }
}

const handleBuilderCanvasClick = (x: number, y: number) => {
  // Only create new nodes if in 'add' tool mode
  if (activeTool.value === 'add') {
    startNodeCreation(x, y)
  }
}

const handleBuilderTargetClick = (personId: number) => {
  // If in targeting mode, add connection
  if (isTargetingMode.value) {
    addConnection(personId)
  }
}

const handleBuilderNodeClick = (personId: number) => {
  // If in select mode, edit the person
  if (activeTool.value === 'select') {
    startEditingPerson(personId)
  }
}

// Handle expansion hotspot click - create new relative of existing person
const handleBuilderExpandNode = (personId: number, connectionType: 'parent' | 'child' | 'spouse', nodeX: number, nodeY: number) => {
  startNodeCreationFromExisting(personId, connectionType, nodeX, nodeY)
}

// Handle marriage child hotspot click - create child linked to both parents
const handleBuilderAddChildToMarriage = (parent1Id: number, parent2Id: number, marriageCenterX: number, marriageCenterY: number) => {
  startChildCreationFromMarriage(parent1Id, parent2Id, marriageCenterX, marriageCenterY)
}

const handleBuilderSaved = async (_personId: number) => {
  // Refresh the tree so the new person appears immediately
  await refresh()
  // Reload search persons via store
  await explorerStore.loadSearchPersons()
}

const handleBuilderCancelled = () => {
  // Nothing special to do, form handles the cleanup
}

const handleBuilderDeleted = async (_personId: number) => {
  // Refresh the tree so the deleted person disappears immediately
  await refresh()
  // Reload search persons after deletion via store
  await explorerStore.loadSearchPersons()
}

const handleBuilderNavigateToPerson = (personId: number) => {
  // Navigate to and edit the person in builder mode
  startEditingPerson(personId)
}

// Context menu handlers
const handleContextMenuSelect = (itemId: string) => {
  showContextMenu.value = false

  if (!contextMenuPersonId.value || !contextMenuPerson.value) return

  switch (itemId) {
    case 'add-child':
      quickAddRelationType.value = 'child'
      showQuickAddRelative.value = true
      break
    case 'add-parent':
      quickAddRelationType.value = 'parent'
      showQuickAddRelative.value = true
      break
    case 'add-spouse':
      quickAddRelationType.value = 'spouse'
      showQuickAddRelative.value = true
      break
    case 'add-sibling':
      quickAddRelationType.value = 'sibling'
      showQuickAddRelative.value = true
      break
    case 'edit':
      // Open edit modal (not builder mode - that's for adding new people)
      editingPerson.value = contextMenuPerson.value
      showEditPersonModal.value = true
      break
    case 'view':
      // Open person panel
      openPersonPanel(contextMenuPersonId.value)
      panToPersonNode(contextMenuPersonId.value)
      break
    case 'delete':
      // Show delete confirmation
      personToDelete.value = contextMenuPerson.value
      showDeleteConfirm.value = true
      break
  }
}

// Delete person handlers
const confirmDeletePerson = async () => {
  if (!personToDelete.value?.id) return

  try {
    // First delete all relationships involving this person
    const relationships = await relationshipRepository.getByPersonId(personToDelete.value.id)
    for (const rel of relationships) {
      if (rel.id) {
        await relationshipRepository.delete(rel.id)
      }
    }

    // Then delete the person
    await personRepository.delete(personToDelete.value.id)

    // Clear selection if deleted person was selected
    if (selectedPersonId.value === personToDelete.value.id) {
      clearSelection()
    }

    // Refresh the tree
    await refresh()
    await explorerStore.loadSearchPersons()

    showDeleteConfirm.value = false
    personToDelete.value = null
  } catch (error) {
    console.error('Failed to delete person:', error)
  }
}

const cancelDeletePerson = () => {
  showDeleteConfirm.value = false
  personToDelete.value = null
}

const handleContextMenuClose = () => {
  showContextMenu.value = false
}

// Edit person modal handlers
const handleEditPersonSaved = async (updatedPerson: Person) => {
  showEditPersonModal.value = false
  editingPerson.value = null

  // Refresh tree and search to show updated data
  await refresh()
  await explorerStore.loadSearchPersons()

  // Pan to the edited person to show changes
  if (updatedPerson.id) {
    setTimeout(() => {
      panToPersonNode(updatedPerson.id!)
    }, 200)
  }
}

const handleEditPersonClose = () => {
  showEditPersonModal.value = false
  editingPerson.value = null
}

const handleQuickAddRelativeSaved = async (personId: number) => {
  showQuickAddRelative.value = false
  quickAddRelationType.value = null
  contextMenuPerson.value = null
  contextMenuPersonId.value = null

  // Refresh tree and search
  await refresh()
  await explorerStore.loadSearchPersons()

  // Pan to the new person
  setTimeout(() => {
    panToPersonNode(personId)
  }, 200)
}

const handleQuickAddRelativeClose = () => {
  showQuickAddRelative.value = false
  quickAddRelationType.value = null
}

// Navigation functions
const goToHome = () => {
  clearFamily()
  clearSelection()
}

const goToMyFamily = () => {
  // Profile-centric: build tree from user's linked person
  if (currentPerson.value?.id) {
    setRootPerson(currentPerson.value.id)
  } else if (primaryFamilyId.value) {
    // Fallback to family-based approach if no linked person
    setFamilyById(primaryFamilyId.value)
  }
}

// Handle family selection from landing page
// Use profile-centric approach when user selects their own family
const handleSelectFamily = (familyId: number) => {
  // If user has a linked person in this family, use profile-centric approach
  if (currentPerson.value?.id && currentPerson.value.familyId === familyId) {
    setRootPerson(currentPerson.value.id)
  } else {
    // Otherwise, use family-based approach
    setFamilyById(familyId)
  }
}

// Handle request to create a new family (from FamilySelector)
const handleCreateNewFamily = () => {
  familyModalInitialQuery.value = ''
  showNewFamilyForm.value = true
}

// Create the new family and enter builder mode (called from NewFamilyModal)
const handleNewFamilyCreate = async (name: string, birthPlace: string) => {
  await createNewFamily(name, birthPlace || undefined)
  // Enter new family mode - auto-creates pending node with lastName pre-filled
  enterNewFamilyMode()
}

// Handle selecting an existing family from the modal
const handleSelectExistingFamily = async (familyId: number) => {
  // Switch to the selected family
  setFamilyById(familyId)
  // Enter builder mode so user can add person to this family
  enterBuilderMode()
  setActiveTool('add')
}

// Handle family selection from FamilySelector - zoom to fit for active view
const handleFamilySelected = async () => {
  await nextTick()
  if (isCosmicViewActive.value) {
    // Cosmic view handles its own refresh via currentFamilyName watcher
    // Just reset zoom after a small delay
    setTimeout(() => {
      cosmicResetZoom()
    }, 200)
  } else if (!isMapViewActive.value && !isGalleryViewActive.value) {
    // Tree view - wait for re-render then zoom to fit
    setTimeout(() => {
      resetZoom()
    }, 100)
  }
}

// Handle zoom from builder overlay - matches D3's default wheel zoom behavior
const handleBuilderZoom = (deltaY: number, deltaMode: number, clientX: number, clientY: number) => {
  if (!svgContainer.value || !isTreeReady()) return

  // Get the mouse position relative to the SVG
  const rect = svgContainer.value.getBoundingClientRect()
  const mouseX = clientX - rect.left
  const mouseY = clientY - rect.top

  // Match D3's wheelDelta calculation: -event.deltaY * (deltaMode === 1 ? 0.05 : deltaMode ? 1 : 0.002)
  const wheelDelta = -deltaY * (deltaMode === 1 ? 0.05 : deltaMode ? 1 : 0.002)
  // D3 uses Math.pow(2, delta) for the scale factor
  const scaleFactor = Math.pow(2, wheelDelta)

  // Get current transform
  const currentT = currentTransform.value

  // Calculate new scale (clamped to extent)
  const newScale = Math.max(0.2, Math.min(4, currentT.k * scaleFactor))

  // Calculate new translation to zoom toward mouse position
  const newX = mouseX - (mouseX - currentT.x) * (newScale / currentT.k)
  const newY = mouseY - (mouseY - currentT.y) * (newScale / currentT.k)

  // Apply transform
  applyTreeTransform(newX, newY, newScale)
}

// Handle pan from builder overlay
const handleBuilderPan = (dx: number, dy: number) => {
  if (!svgContainer.value || !isTreeReady()) return

  // Get current transform and add delta
  const currentT = currentTransform.value
  const newX = currentT.x + dx
  const newY = currentT.y + dy

  // Apply transform
  applyTreeTransform(newX, newY, currentT.k)
}

// Export/Import functions
const handleExport = () => {
  explorerStore.openExportModal()
}

const doExport = async (options: { includeData: boolean; includeEmbeddings: boolean }) => {
  isExporting.value = true
  try {
    await downloadExport(options)
    showExportModal.value = false
  } catch (error) {
    console.error('Export failed:', error)
    alert('Export failed. Please try again.')
  } finally {
    isExporting.value = false
  }
}

const triggerImport = () => {
  fileInput.value?.click()
  showAppMenu.value = false
}

const handleFileSelect = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  try {
    const data = await readJsonFile(file)
    explorerStore.setPendingImport(file.name, data)
  } catch (error: unknown) {
    console.error('Failed to read file:', error)
    alert((error as Error).message || 'Failed to read file.')
  } finally {
    target.value = ''
  }
}

const doImport = async (options: { importData: boolean; importEmbeddings: boolean }) => {
  if (!pendingImportData.value) return

  const confirmMsg = stats.value.persons > 0 || stats.value.photos > 0
    ? 'This will replace selected data. Are you sure?'
    : 'Import data from this file?'

  if (!confirm(confirmMsg)) {
    return
  }

  isImporting.value = true
  try {
    await importData(pendingImportData.value, options)
    explorerStore.clearPendingImport()
    alert(`Import complete!`)
    window.location.reload()
  } catch (error: unknown) {
    console.error('Import failed:', error)
    alert((error as Error).message || 'Import failed.')
  } finally {
    isImporting.value = false
  }
}

const cancelImport = () => {
  explorerStore.clearPendingImport()
}

const handleClearData = async () => {
  if (stats.value.persons === 0 && stats.value.photos === 0) {
    alert('Database is already empty.')
    return
  }

  if (!confirm('Delete ALL data? This cannot be undone.')) return

  try {
    await clearAllData()
    alert('All data cleared.')
    window.location.reload()
  } catch (error) {
    console.error('Clear failed:', error)
    alert('Failed to clear data.')
  } finally {
    showAppMenu.value = false
  }
}

const handleCleanupEmbeddings = async () => {
  showAppMenu.value = false
  try {
    // Dynamic import to avoid loading ML libraries until needed
    const { faceService } = await import('../services/faceDetection')
    const result = await faceService.cleanupEmbeddings()
    alert(`Cleanup complete!\nRemoved: ${result.removed} duplicate embeddings\nKept: ${result.kept} unique embeddings`)
  } catch (error) {
    console.error('Cleanup failed:', error)
    alert('Failed to cleanup embeddings.')
  }
}

onMounted(async () => {
  await ensureHistoricalFamilies()
  await loadData()
  await loadFamilyObjects()

  // Load search data and stats via store
  await explorerStore.initialize()

  // Profile-centric: If user is logged in and has a linked person, build tree from them
  if (isLoggedIn.value && currentPerson.value?.id) {
    setRootPerson(currentPerson.value.id)
  }

  // Setup resize observer
  if (svgContainer.value) {
    resizeObserver = new ResizeObserver(() => {
      // Track dimensions for builder overlay
      if (svgContainer.value) {
        svgDimensions.value = {
          width: svgContainer.value.clientWidth,
          height: svgContainer.value.clientHeight
        }
      }
      if (treeData.value) {
        renderTree()
      }
    })
    resizeObserver.observe(svgContainer.value)
    // Initial dimensions
    svgDimensions.value = {
      width: svgContainer.value.clientWidth,
      height: svgContainer.value.clientHeight
    }
  }

  // Initial render
  if (treeData.value) {
    renderTree()
  }
})

onUnmounted(() => {
  if (resizeObserver) {
    resizeObserver.disconnect()
  }
  // Cleanup map if active
  if (isMapViewActive.value) {
    cleanupMap()
  }
})

// Zoom controls (delegates to composable for tree, handles map via composable)
const zoomIn = () => {
  if (isMapViewActive.value) {
    mapZoomIn()
    return
  }
  if (isCosmicViewActive.value) {
    cosmicZoomIn()
    return
  }
  treeZoomIn()
}

const zoomOut = () => {
  if (isMapViewActive.value) {
    mapZoomOut()
    return
  }
  if (isCosmicViewActive.value) {
    cosmicZoomOut()
    return
  }
  treeZoomOut()
}

const resetZoom = async () => {
  if (isMapViewActive.value) {
    mapResetZoom()
    return
  }
  if (isCosmicViewActive.value) {
    cosmicResetZoom()
    return
  }
  await treeResetZoom(clearSelection)
}

// Re-render tree when line style changes
watch(useCurvedLines, () => {
  if (treeData.value) {
    renderTree()
  }
})

// Watch for person selection changes (e.g., from gallery) and pan to them
watch(selectedPersonId, async (newId, oldId) => {
  // Update selection halo + blood relative highlighting
  if (oldId !== null) {
    updateSelectionHalo(null)
  }
  if (newId !== null) {
    updateSelectionHalo(newId, allRelationships.value)
  }

  if (newId !== null && newId !== oldId) {
    // Pan to the person with small delay
    setTimeout(() => {
      panToPersonNode(newId)
    }, 100)
  }
})

// ==================== MAP VIEW FUNCTIONS ====================

/**
 * Toggle between tree view and map view
 */
const toggleMapView = async () => {
  if (isMapViewActive.value) {
    cleanupMap()
    deactivateMapView()
  } else {
    // If gallery view is active, deactivate it first
    if (isGalleryViewActive.value) {
      deactivateGalleryView()
    }
    // Refresh person data to get latest residence locations
    await refresh()
    activateMapView()
    await nextTick()
    await initializeMap()
  }
}

// Re-initialize map when family changes (if map view is active)
watch(currentFamilyId, async (newId, oldId) => {
  if (isMapViewActive.value && newId !== oldId) {
    cleanupMap()
    await nextTick()
    await initializeMap()
  }
})

/**
 * Toggle gallery view
 */
const toggleGalleryView = async () => {
  if (isGalleryViewActive.value) {
    deactivateGalleryView()
  } else {
    // If map view is active, deactivate it first
    if (isMapViewActive.value) {
      cleanupMap()
      deactivateMapView()
    }
    // If cosmic view is active, deactivate it first
    if (isCosmicViewActive.value) {
      cleanupCosmic()
      isCosmicViewActive.value = false
    }
    activateGalleryView()
    // Photos are loaded automatically via watcher in FamilyGalleryView
  }
}

/**
 * Toggle cosmic view
 */
const toggleCosmicView = async () => {
  if (isCosmicViewActive.value) {
    cleanupCosmic()
    isCosmicViewActive.value = false
  } else {
    // If map view is active, deactivate it first
    if (isMapViewActive.value) {
      cleanupMap()
      deactivateMapView()
    }
    // If gallery view is active, deactivate it first
    if (isGalleryViewActive.value) {
      deactivateGalleryView()
    }
    isCosmicViewActive.value = true
    await nextTick()
    initializeCosmic()
  }
}

/**
 * Toggle timeline map overlay
 */
const toggleTimelineMap = () => {
  showTimelineMap.value = !showTimelineMap.value
}

// ==================== END MAP VIEW FUNCTIONS ====================

const addRelationship = async (person1Id: number, person2Id: number, type: RelationshipType) => {
  try {
    await relationshipRepository.create(person1Id, person2Id, type)
    await refresh()
  } catch (error: any) {
    alert(error.message || 'Failed to create relationship')
  }
}


// Watch for tree data changes - only render if tree view is active
watch(treeData, () => {
  if (treeData.value && svgContainer.value && !isCosmicViewActive.value && !isMapViewActive.value && !isGalleryViewActive.value) {
    renderTree()
    // Re-apply blood relative highlights after tree rebuild (renderTree replaces SVG)
    if (selectedPersonId.value) {
      updateSelectionHalo(selectedPersonId.value, allRelationships.value)
    }
    // Show onboarding step for tree interaction (after a delay)
    if (!isOnboardingStepCompleted('tree-click')) {
      setTimeout(() => showOnboardingStep('tree-click'), 1000)
    }
  }
})

// Watch for family name changes - only affect active view
watch(currentFamilyName, async (newFamily) => {
  if (newFamily) {
    if (isCosmicViewActive.value) {
      // Refresh cosmic view with new family constellation
      await nextTick()
      cleanupCosmic()
      await loadFamilyObjects()
      await nextTick()
      initializeCosmic()
    } else if (!isMapViewActive.value && !isGalleryViewActive.value) {
      // Tree view - re-render (delay lets DOM settle after landing→tree transition)
      setTimeout(() => {
        renderTree()
        // Apply blood relative highlights if a person was already selected
        if (selectedPersonId.value) {
          updateSelectionHalo(selectedPersonId.value, allRelationships.value)
        }
      }, 50)
    }
  }
})

// Re-render when panel OPENS (to recenter on selected person)
// Skip when panel closes to prevent tree from panning away
// Skip re-centering in builder mode to prevent view from shifting
// Skip if not in tree view
watch(showPersonPanel, (isOpen) => {
  if (isBuilderMode.value) return
  if (isCosmicViewActive.value || isMapViewActive.value || isGalleryViewActive.value) return
  // Only re-render when panel opens, not when it closes
  if (isOpen && treeData.value && svgContainer.value) {
    renderTree()
    // Re-apply blood relative highlights after re-render (renderTree rebuilds SVG)
    if (selectedPersonId.value) {
      updateSelectionHalo(selectedPersonId.value, allRelationships.value)
    }
    // Complete tree-click step and show right-click hint
    completeOnboardingStep('tree-click')
    if (!isOnboardingStepCompleted('right-click')) {
      setTimeout(() => showOnboardingStep('right-click'), 500)
    }
  }
})

// Switch map tiles when theme changes
watch(isDark, (dark) => {
  updateMapThemeTiles(dark)
  updateTreeStarColors()
})
</script>

<template>
  <div class="h-full w-full relative">
    <!-- Full-screen Graph Canvas (Tree View) -->
    <div
      v-show="!isMapViewActive && !isGalleryViewActive && !isCosmicViewActive"
      ref="svgContainer"
      class="absolute inset-0"
      :style="{ backgroundColor: isDark ? '#0a0a0f' : '#ffffff' }"
    ></div>
    <!-- Bottom gradient overlay (dark mode only) -->
    <div
      v-show="!isMapViewActive && !isGalleryViewActive && !isCosmicViewActive && isDark"
      class="absolute inset-x-0 bottom-0 h-[20%] pointer-events-none bg-gradient-to-t from-[#1a1a2e]/30 to-transparent"
    ></div>

    <!-- Tree Builder Overlay (on top of tree SVG) -->
    <TreeBuilderOverlay
      v-if="!isMapViewActive && !isGalleryViewActive && !isCosmicViewActive && isBuilderMode"
      :svg-width="svgDimensions.width"
      :svg-height="svgDimensions.height"
      :transform="currentTransform"
      :svg-container="svgContainer"
      @canvas-click="handleBuilderCanvasClick"
      @target-click="handleBuilderTargetClick"
      @node-click="handleBuilderNodeClick"
      @expand-node="handleBuilderExpandNode"
      @add-child-to-marriage="handleBuilderAddChildToMarriage"
      @zoom="handleBuilderZoom"
      @pan="handleBuilderPan"
    />

    <!-- Map Container (Map View) -->
    <div
      v-if="isMapViewActive"
      ref="mapContainer"
      class="absolute inset-0 bg-[#e8e8e8] dark:bg-[#1d1f21]"
    ></div>

    <!-- Gallery View Container -->
    <div
      v-if="isGalleryViewActive"
      class="absolute inset-0"
    >
      <FamilyGalleryView />
    </div>

    <!-- Cosmic View Container -->
    <div
      v-if="isCosmicViewActive"
      ref="cosmicContainer"
      class="absolute inset-0"
    ></div>
    <!-- Bottom gradient overlay for cosmic view (dark mode only) -->
    <div
      v-if="isCosmicViewActive && isDark"
      class="absolute inset-x-0 bottom-0 h-[20%] pointer-events-none bg-gradient-to-t from-[#1a1a2e]/30 to-transparent"
    ></div>

    <!-- Loading state -->
    <div v-if="isLoading" class="absolute inset-0 flex items-center justify-center bg-theme-secondary/50">
      <div class="text-theme-secondary">Loading...</div>
    </div>

    <!-- Landing page - personalized UI (shown when no family selected) -->
    <ExplorerLandingPage
      v-else-if="!currentFamilyName"
      :is-logged-in="isLoggedIn"
      :current-user="currentUser"
      :all-families-data="allFamiliesData"
      :all-persons="allPersons"
      :all-relationships="allRelationships"
      :get-family-name-by-id="getFamilyNameById"
      :profile-pictures="profilePictures"
      @select-person="handleSelectPerson"
      @add-person="handleAddPersonFromSearch"
      @select-family="handleSelectFamily"
      @create-family="handleCreateNewFamily"
      @logout="handleLogout"
    />

    <!-- Empty state - no families defined -->
    <div v-else-if="allFamilies.length === 0" class="absolute inset-0 flex items-center justify-center">
      <div class="text-center p-8 bg-theme-secondary border border-theme rounded-lg max-w-md">
        <p class="text-theme-secondary mb-4">
          No family names defined yet. Add a "Birth Name" to people to group them into families.
        </p>
        <p class="text-xs text-theme-muted">
          Search for a person, then edit their profile to add their birth family name.
        </p>
      </div>
    </div>

    <!-- Empty state - new family mode (family selected but no people yet and no form open) -->
    <div
      v-else-if="isNewFamilyMode && currentFamilyName && !hasTreePersons && !pendingNode"
      class="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
    >
      <div class="text-center p-8 bg-theme-secondary/90 border border-theme rounded-lg max-w-md pointer-events-auto">
        <h3 class="text-lg font-semibold text-theme-primary mb-2" style="font-family: 'Libre Baskerville', serif;">
          {{ currentFamilyName }}
        </h3>
        <p class="text-theme-secondary mb-4">
          Click anywhere on the canvas to add the first family member.
        </p>
        <p class="text-xs text-theme-muted">
          They will become the starting point of your family tree. You can add their relatives using the connection hotspots that appear after saving.
        </p>
      </div>
    </div>

    <!-- Empty state - no relationships (only show if no tree data with persons) -->
    <div v-else-if="allRelationships.length === 0 && !isNewFamilyMode && !hasTreePersons" class="absolute inset-0 flex items-center justify-center">
      <div class="text-center p-8 bg-theme-secondary border border-theme rounded-lg max-w-md">
        <p class="text-theme-secondary mb-4">
          No relationships defined yet.
        </p>
        <button
          @click="showAddRelationship = true"
          class="px-6 py-3 bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 transition-colors rounded"
        >
          Add First Relationship
        </button>
      </div>
    </div>

    <!-- Navigation Bar (top left) - shows when viewing a family -->
    <div
      v-if="currentFamilyName"
      class="absolute top-4 left-4 z-[1001] flex items-center gap-2 transition-all duration-300"
      :class="showContributeModal ? 'opacity-40 blur-sm pointer-events-none' : ''"
    >
      <!-- Home button -->
      <button
        @click="goToHome"
        class="p-2 bg-theme-secondary border border-theme rounded-lg shadow-lg text-theme-secondary hover:text-theme-primary hover:bg-theme-tertiary transition-colors"
        title="Go to Home"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
        </svg>
      </button>

      <!-- Current family indicator -->
      <div class="flex items-center gap-2 px-3 py-2 bg-theme-secondary border border-theme rounded-lg shadow-lg">
        <span class="text-sm text-theme-secondary">Viewing:</span>
        <span class="text-sm font-medium text-theme-primary">{{ currentFamilyName }}</span>

        <!-- Permission badge -->
        <span
          v-if="canEditCurrentFamily"
          class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
        >
          Can Edit
        </span>
        <span
          v-else
          class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-theme-tertiary text-theme-muted"
        >
          View Only
        </span>
      </div>

      <!-- My Family button (only show if not on own family) -->
      <button
        v-if="!isOwnFamily && primaryFamilyId && isLoggedIn"
        @click="goToMyFamily"
        class="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg shadow-lg hover:opacity-90 transition-opacity text-sm font-medium"
        title="Go to My Family"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
        </svg>
        My Family
      </button>
    </div>

    <!-- Floating Search (top center) - only show when a family is selected -->
    <div
      v-if="currentFamilyName"
      class="absolute top-4 -translate-x-1/2 z-[1001] flex items-center gap-3 transition-all duration-300"
      :class="[
        showContributeModal ? 'opacity-40 blur-sm pointer-events-none' : '',
        showPersonPanel ? 'left-3/4' : 'left-1/2'
      ]"
    >
      <!-- Map-specific search bar (location-first) -->
      <MapSearchBar
        v-if="isMapViewActive"
        v-model="searchQuery"
        v-model:show-results="showSearchResults"
        :persons="treePersons"
        :profile-pictures="profilePictures"
        :geocoded-locations="geocodedLocations"
        @select-person="handleSelectPerson"
        @select-location="handleSelectLocation"
      />
      <!-- Standard search bar for tree view -->
      <ExplorerSearchBar
        v-else
        v-model="searchQuery"
        v-model:show-results="showSearchResults"
        :persons="searchPersons"
        :get-family-name-by-id="getFamilyNameById"
        :profile-pictures="profilePictures"
        variant="compact"
        @select-person="handleSelectPerson"
        @add-person="handleAddPersonFromSearch"
      />
    </div>

    <!-- Family Selector (footer - bottom center) - only show when a family is selected -->
    <div
      v-if="currentFamilyName"
      class="absolute bottom-3 -translate-x-1/2 z-[1001] transition-all duration-300"
      :class="[
        showContributeModal ? 'opacity-40 blur-sm pointer-events-none' : '',
        showPersonPanel ? 'left-3/4' : 'left-1/2'
      ]"
    >
      <FamilySelector
        @create-new-family="handleCreateNewFamily"
        @family-selected="handleFamilySelected"
      />
    </div>

    <!-- New Family Form Modal -->
    <NewFamilyModal
      v-model:show="showNewFamilyForm"
      :initial-search-query="familyModalInitialQuery"
      @create="handleNewFamilyCreate"
      @select-family="handleSelectExistingFamily"
    />

    <!-- Floating App Menu (top right) - only show when viewing a family -->
    <ExplorerAppMenu
      v-if="currentFamilyName"
      :is-dark="isDark"
      :is-logged-in="isLoggedIn"
      :current-user="currentUser"
      @add-person="openAddPersonModal"
      @contribute-image="showContributeModal = true"
      @export="handleExport"
      @import="triggerImport"
      @toggle-theme="toggleTheme"
      @logout="handleLogout"
      @cleanup-embeddings="handleCleanupEmbeddings"
      @clear-data="handleClearData"
    />

    <div v-if="currentFamilyName" class="absolute top-4 right-4 z-[1000]">
      <!-- Hidden file input for import -->
      <input
        ref="fileInput"
        type="file"
        accept=".json"
        class="hidden"
        @change="handleFileSelect"
      />
    </div>

    <!-- Builder Mode Toggle & Toolbar (top left) - only show if user can edit -->
    <ExplorerBuilderToolbar
      v-if="canEditCurrentFamily && (allPersons.length > 0 || isNewFamilyMode) && !isMapViewActive && !isGalleryViewActive && (treeData || isNewFamilyMode)"
      :is-builder-mode="isBuilderMode"
      :active-tool="activeTool"
      :show-contribute-modal="showContributeModal"
      @toggle-builder-mode="toggleBuilderMode"
      @set-active-tool="setActiveTool"
    />

    <!-- View Mode Toggles (bottom left, offset when panel open) -->
    <div v-if="currentFamilyName" data-onboarding="view-toggles">
      <ExplorerViewToggles
        :is-map-view-active="isMapViewActive"
        :is-gallery-view-active="isGalleryViewActive"
        :is-cosmic-view-active="isCosmicViewActive"
        :is-timeline-map-active="showTimelineMap"
        :is-builder-mode="isBuilderMode"
        :is-geocoding="isGeocoding"
        :is-loading-photos="isLoadingPhotos"
        :geocoding-progress="geocodingProgress"
        :show-person-panel="showPersonPanel"
        :show-contribute-modal="showContributeModal"
        @toggle-tree-view="showTimelineMap ? (showTimelineMap = false) : (isMapViewActive ? toggleMapView() : (isGalleryViewActive ? toggleGalleryView() : (isCosmicViewActive ? toggleCosmicView() : null)))"
        @toggle-map-view="toggleMapView"
        @toggle-gallery-view="toggleGalleryView"
        @toggle-cosmic-view="toggleCosmicView"
        @toggle-timeline-map="toggleTimelineMap"
      />
    </div>

    <!-- Line style toggle (above zoom controls, tree view only) -->
    <div
      v-if="treeData && !isMapViewActive && !isGalleryViewActive && !isCosmicViewActive && !isBuilderMode"
      class="absolute bottom-[120px] right-4 z-[1000]"
    >
      <button
        @click="useCurvedLines = !useCurvedLines"
        class="flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-lg hover:bg-[var(--bg-tertiary)] transition-colors"
        :title="useCurvedLines ? 'Prebaci na prave linije' : 'Prebaci na krive linije'"
      >
        <svg v-if="useCurvedLines" class="w-4 h-4 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path d="M4 4c0 8 4 12 8 12s8-4 8-12" stroke-linecap="round"/>
        </svg>
        <svg v-else class="w-4 h-4 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path d="M4 4v10h16V4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span class="text-[10px] font-medium text-[var(--text-muted)]">{{ useCurvedLines ? 'Krive' : 'Prave' }}</span>
      </button>
    </div>

    <!-- Zoom controls (bottom right) -->
    <ExplorerZoomControls
      v-if="allPersons.length > 0 && (treeData || isMapViewActive || isCosmicViewActive) && !isGalleryViewActive"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @reset-zoom="resetZoom"
    />

    <!-- Cosmic View Depth Toggle (bottom right, above zoom controls) -->
    <div
      v-if="isCosmicViewActive"
      class="absolute bottom-32 right-4 z-[1000]"
    >
      <button
        @click="cosmicToggleDepth"
        class="flex items-center gap-2 px-3 py-2 bg-theme-secondary border border-theme rounded-lg shadow-lg hover:bg-theme-tertiary transition-colors"
        :title="cosmicViewDepth === 1 ? 'Show extended families (depth 2)' : 'Show direct families only (depth 1)'"
      >
        <svg class="w-4 h-4 text-theme-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="3" stroke-width="2"/>
          <circle cx="12" cy="12" r="7" stroke-width="2" stroke-dasharray="4 2"/>
          <circle v-if="cosmicViewDepth === 2" cx="12" cy="12" r="11" stroke-width="2" stroke-dasharray="4 2"/>
        </svg>
        <span class="text-sm text-theme-primary">
          Depth {{ cosmicViewDepth }}
        </span>
      </button>
    </div>

    <!-- Add Relationship Modal -->
    <AddRelationshipModal
      v-model:show="showAddRelationship"
      :persons="allPersons"
      @add="addRelationship"
    />

    <!-- Export Modal -->
    <ExportModal
      v-model:show="showExportModal"
      :is-exporting="isExporting"
      @export="doExport"
    />

    <!-- Import Modal -->
    <ImportModal
      v-model:show="showImportModal"
      :is-importing="isImporting"
      :file-name="pendingImportFileName"
      :import-data="pendingImportData"
      @import="doImport"
      @cancel="cancelImport"
    />

    <!-- Add Person Modal -->
    <AddPersonModal
      v-if="showAddPersonModal"
      @close="showAddPersonModal = false"
      @saved="handlePersonSaved"
    />

    <!-- Quick Person Form (from search) -->
    <QuickPersonForm
      :visible="showQuickPersonForm"
      :first-name="quickPersonData?.firstName || ''"
      :last-name="quickPersonData?.lastName || ''"
      :gender="quickPersonData?.gender || null"
      :birth-name="quickPersonData?.lastName || ''"
      :first-name-needs-review="quickPersonData?.firstNameNeedsReview"
      :last-name-needs-review="quickPersonData?.lastNameNeedsReview"
      :gender-needs-review="quickPersonData?.genderNeedsReview"
      :is-loading="isParsingName"
      @next="handleQuickPersonNext"
      @cancel="handleQuickPersonCancel"
    />

    <!-- Family Confirmation Form (step 2) -->
    <FamilyConfirmationForm
      :visible="showFamilyConfirmation"
      :first-name="pendingPersonData?.firstName || ''"
      :last-name="pendingPersonData?.lastName || ''"
      :gender="pendingPersonData?.gender || 'male'"
      :birth-name="pendingPersonData?.birthName || ''"
      @confirm="handleFamilyConfirmationConfirm"
      @back="handleFamilyConfirmationBack"
      @cancel="handleFamilyConfirmationCancel"
    />

    <!-- Contribute Image Modal -->
    <ContributeImageModal
      v-model:show="showContributeModal"
      @saved="refresh"
    />

    <!-- Tree Builder Form (slide-in panel) -->
    <TreeBuilderForm
      @saved="handleBuilderSaved"
      @cancelled="handleBuilderCancelled"
      @deleted="handleBuilderDeleted"
      @navigate-to-person="handleBuilderNavigateToPerson"
    />

    <!-- Context Menu (right-click on person) -->
    <ContextMenu
      :show="showContextMenu"
      :x="contextMenuX"
      :y="contextMenuY"
      :items="contextMenuItems"
      @select="handleContextMenuSelect"
      @close="handleContextMenuClose"
    />

    <!-- Edit Person Modal (for editing person details without builder mode) -->
    <EditPersonModal
      :show="showEditPersonModal"
      :person="editingPerson"
      @saved="handleEditPersonSaved"
      @close="handleEditPersonClose"
    />

    <!-- Quick Add Relative Form -->
    <QuickAddRelativeForm
      :show="showQuickAddRelative"
      :relative-of="contextMenuPerson"
      :relation-type="quickAddRelationType"
      @saved="handleQuickAddRelativeSaved"
      @close="handleQuickAddRelativeClose"
    />

    <!-- Command Palette (Ctrl+K) -->
    <CommandPalette
      :persons="searchPersons"
      :profile-pictures="profilePictures"
      :get-family-name-by-id="getFamilyNameById"
      @select-person="handleSelectPerson"
      @add-person="handleAddPersonFromSearch"
    />

    <!-- Onboarding Tooltips -->
    <OnboardingTooltip
      step="tree-click"
      target-selector=".tree-node"
      position="right"
      :show="isOnboardingVisible && currentOnboardingStep === 'tree-click'"
    />
    <OnboardingTooltip
      step="right-click"
      target-selector=".tree-node"
      position="right"
      :show="isOnboardingVisible && currentOnboardingStep === 'right-click'"
    />
    <OnboardingTooltip
      step="view-toggle"
      target-selector="[data-onboarding='view-toggles']"
      position="left"
      :show="isOnboardingVisible && currentOnboardingStep === 'view-toggle'"
    />

    <!-- Timeline Map Overlay -->
    <TimelineMapView
      v-if="showTimelineMap"
      :persons="treePersons"
      :profile-pictures="profilePictures"
      :family-name="currentFamilyName || ''"
      :can-edit="canEditCurrentFamily"
      @close="showTimelineMap = false"
      @go-home="showTimelineMap = false; goToHome()"
    />

    <!-- Delete confirmation modal -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="showDeleteConfirm" class="delete-modal-backdrop" @click.self="cancelDeletePerson">
          <div class="delete-modal">
            <div class="delete-modal-icon">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
            </div>
            <h3>Obriši osobu?</h3>
            <p v-if="personToDelete">
              Da li sigurno želiš da obrišeš <strong>{{ personToDelete.firstName }} {{ personToDelete.lastName }}</strong>?
              Ova akcija se ne može poništiti.
            </p>
            <div class="delete-modal-actions">
              <button class="cancel-btn" @click="cancelDeletePerson">Otkaži</button>
              <button class="confirm-delete-btn" @click="confirmDeletePerson">Obriši</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.2s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

/* Search result hover */
.search-result:hover {
  background-color: rgba(128, 128, 128, 0.2);
}

/* Delete Modal */
.delete-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.delete-modal {
  background: #ffffff;
  border-radius: 20px;
  padding: 32px;
  max-width: 400px;
  width: 100%;
  text-align: center;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
}

.delete-modal-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fef2f2;
  border-radius: 50%;
  color: #dc2626;
}

.delete-modal h3 {
  margin: 0 0 12px;
  font-size: 20px;
  font-weight: 600;
  color: #1e293b;
}

.delete-modal p {
  margin: 0 0 24px;
  font-size: 15px;
  color: #64748b;
  line-height: 1.5;
}

.delete-modal p strong {
  color: #1e293b;
}

.delete-modal-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.delete-modal .cancel-btn {
  padding: 12px 24px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.delete-modal .cancel-btn:hover {
  background: #f8fafc;
  color: #334155;
}

.delete-modal .confirm-delete-btn {
  padding: 12px 24px;
  border: none;
  background: #dc2626;
  color: #ffffff;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.delete-modal .confirm-delete-btn:hover {
  background: #b91c1c;
}

/* Dark mode for delete modal */
@media (prefers-color-scheme: dark) {
  .delete-modal {
    background: #1e293b;
  }

  .delete-modal-icon {
    background: #450a0a;
  }

  .delete-modal h3 {
    color: #f1f5f9;
  }

  .delete-modal p {
    color: #94a3b8;
  }

  .delete-modal p strong {
    color: #f1f5f9;
  }

  .delete-modal .cancel-btn {
    background: #334155;
    border-color: #475569;
    color: #94a3b8;
  }

  .delete-modal .cancel-btn:hover {
    background: #475569;
    color: #f1f5f9;
  }
}

/* Fade transition for modal */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

<style>
/* Ensure map attribution doesn't block UI */
.leaflet-control-attribution {
  font-size: 10px;
  background: rgba(255, 255, 255, 0.7) !important;
}

/* SVG overlay styles */
.map-svg-overlay {
  overflow: visible;
}
</style>
