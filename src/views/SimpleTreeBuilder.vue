<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useFamilyTree } from '../composables/useFamilyTree'
import { useTreeBuilder } from '../composables/useTreeBuilder'
import { useGenerationTree } from '../composables/useGenerationTree'
import { usePersonSelection } from '../composables/usePersonSelection'
import { useTheme } from '../composables/useTheme'
import { useAuth } from '../composables/useAuth'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import type { Person, Relationship } from '../types'
import type { ConnectionType, BuilderFormData } from '../types/treeBuilder'
import { defaultFormData } from '../types/treeBuilder'

const router = useRouter()
const { t } = useI18n()
const { primaryFamilyId, currentPerson } = useAuth()

// Components
import SimpleTreeCanvas from '../components/tree/SimpleTreeCanvas.vue'
import BuilderToolbar from '../components/tree/BuilderToolbar.vue'
import QuickAddForm from '../components/tree/QuickAddForm.vue'
import ConnectionTypeModal from '../components/tree/ConnectionTypeModal.vue'
import ConnectionsSidebar from '../components/tree/ConnectionsSidebar.vue'
import LinkAfterCopyModal from '../components/tree/LinkAfterCopyModal.vue'
import MandatoryLinkModal from '../components/tree/MandatoryLinkModal.vue'
// PersonDetailPanel is global in App.vue - no need to import

const { isDark } = useTheme()

// Family tree data
const {
  allPersons,
  allRelationships,
  currentFamilyId,
  currentFamilyName,
  profilePictures,
  loadData,
  setFamilyById
} = useFamilyTree()

// Tree builder
const {
  isBuilderMode,
  activeTool,
  pendingNode,
  enterBuilderMode,
  exitBuilderMode,
  setActiveTool,
  startNodeCreationWithGeneration,
  savePendingNode
} = useTreeBuilder()

// Generation-based tree
const {
  isDraggingNewNode,
  draggingNode,
  isConnecting,
  connectionDrag,
  generationZones,
  buildGenerationZones,
  startDraggingNewNode,
  updateDraggingNode,
  finishDraggingNewNode,
  cancelDragging,
  startConnection,
  updateConnection,
  finishConnection,
  cancelConnection,
  createConnection,
  getNextOrderInGeneration,
  recalculateTreeLayout,
  repairFamilyGenerations
} = useGenerationTree()

// Person selection
const { selectedPersonId, selectPerson } = usePersonSelection()

// Local state
const canvasRef = ref<HTMLDivElement | null>(null)
const treeCanvasRef = ref<InstanceType<typeof SimpleTreeCanvas> | null>(null)
const showQuickAddForm = ref(false)
const quickAddGeneration = ref(0)
const showConnectionModal = ref(false)
const connectionFromPerson = ref<Person | null>(null)
const connectionToPerson = ref<Person | null>(null)
const hoverPersonId = ref<number | undefined>()
const showDeleteConfirm = ref(false)
const personToDelete = ref<Person | null>(null)

// Link after copy modal state
const showLinkAfterCopyModal = ref(false)
const linkAfterCopyCopiedPerson = ref<Person | null>(null)
const linkAfterCopyNewPersonId = ref<number | null>(null)
const linkAfterCopyConnectionType = ref<'parent' | 'child' | 'spouse'>('parent')
const linkAfterCopyCandidates = ref<Person[]>([])
const linkAfterCopyTargetGeneration = ref(0)

// Mandatory link modal state (for newly created persons)
const showMandatoryLinkModal = ref(false)
const newlyCreatedPerson = ref<Person | null>(null)
const newlyCreatedPersonId = ref<number | null>(null)

// Get the effective family ID for filtering - prefer primaryFamilyId, fallback to currentFamilyId or person's familyId
const effectiveFamilyId = computed(() => {
  // First: user's primary/owned family
  if (primaryFamilyId.value) return primaryFamilyId.value
  // Second: currently selected family
  if (currentFamilyId.value) return currentFamilyId.value
  // Third: current person's family
  if (currentPerson.value?.familyId) return currentPerson.value.familyId
  return null
})

// Filter persons - show ONLY those belonging to user's own family
const familyPersons = computed(() => {
  const familyId = effectiveFamilyId.value

  // If no family, show nothing - user needs to have a family first
  if (!familyId) {
    console.warn('[Builder] No family ID available')
    return []
  }

  // STRICTLY filter by user's family - no exceptions
  return allPersons.value.filter(p => p.familyId === familyId)
})

// Filter relationships - show ONLY those between persons in user's family
const familyRelationships = computed(() => {
  const familyPersonIds = new Set(familyPersons.value.map(p => p.id))

  // Only include relationships where BOTH persons are in the family
  return allRelationships.value.filter(r =>
    familyPersonIds.has(r.personId1) && familyPersonIds.has(r.personId2)
  )
})

// Initialize
onMounted(async () => {
  await loadData()
  enterBuilderMode()

  // Set family to user's effective family
  const familyId = effectiveFamilyId.value
  if (familyId) {
    setFamilyById(familyId, currentPerson.value?.id)
  }

  // Build initial generation zones
  if (canvasRef.value) {
    const rect = canvasRef.value.getBoundingClientRect()
    buildGenerationZones(rect.height, rect.height / 2)
  }
})

// Cleanup on navigation away
onBeforeUnmount(() => {
  // Clean up drag-to-place listeners
  if (dragCleanup) {
    dragCleanup()
    dragCleanup = null
  }
  // Clean up connection drag listeners
  if (connectionCleanup) {
    connectionCleanup()
    connectionCleanup = null
  }
  // Cancel any active dragging/connection state
  cancelDragging()
  cancelConnection()
  // Exit builder mode and reset tool
  exitBuilderMode(true)
})

// Update zones on resize
watch(() => canvasRef.value, (el) => {
  if (el) {
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        buildGenerationZones(entry.contentRect.height, entry.contentRect.height / 2)
      }
    })
    observer.observe(el)
  }
})

// Handle tool change
function handleToolChange(tool: string) {
  setActiveTool(tool as any)
}

// Click-to-place: track active listeners for cleanup
let dragCleanup: (() => void) | null = null
// Connection drag: track active listeners for cleanup
let connectionCleanup: (() => void) | null = null

// Handle click to start placing a new node
function handleStartDragNew(_event: MouseEvent) {
  if (!canvasRef.value) return

  // If already dragging, cancel first
  if (dragCleanup) {
    dragCleanup()
  }

  const rect = canvasRef.value.getBoundingClientRect()

  // Start ghost at center of canvas (convert screen center to SVG coords)
  const centerScreenX = rect.width / 2
  const centerScreenY = rect.height / 2
  if (treeCanvasRef.value) {
    const svgCenter = treeCanvasRef.value.screenToSvg(centerScreenX, centerScreenY)
    startDraggingNewNode(svgCenter.x, svgCenter.y)
  } else {
    startDraggingNewNode(centerScreenX, centerScreenY)
  }

  // Track mouse movement (no button held - just follow cursor)
  const handleMouseMove = (e: MouseEvent) => {
    if (!canvasRef.value) return
    const r = canvasRef.value.getBoundingClientRect()
    const screenX = Math.max(0, Math.min(r.width, e.clientX - r.left))
    const screenY = Math.max(0, Math.min(r.height, e.clientY - r.top))
    if (treeCanvasRef.value) {
      const svg = treeCanvasRef.value.screenToSvg(screenX, screenY)
      updateDraggingNode(svg.x, svg.y)
    } else {
      updateDraggingNode(screenX, screenY)
    }
  }

  // Click to place (next click after the initial one)
  let ignoreFirstClick = true
  const handleClick = (e: MouseEvent) => {
    // Ignore the initial click that started the drag
    if (ignoreFirstClick) {
      ignoreFirstClick = false
      return
    }

    if (!canvasRef.value) {
      cleanup()
      return
    }

    const r = canvasRef.value.getBoundingClientRect()
    const screenX = e.clientX - r.left
    const screenY = e.clientY - r.top
    const isInCanvas = screenX >= 0 && screenX <= r.width && screenY >= 0 && screenY <= r.height

    // Convert to SVG coords for the final placement
    if (isInCanvas && treeCanvasRef.value) {
      const svg = treeCanvasRef.value.screenToSvg(screenX, screenY)
      updateDraggingNode(svg.x, svg.y)
    }

    if (isInCanvas) {
      const result = finishDraggingNewNode()
      if (result) {
        quickAddGeneration.value = result.generation
        showQuickAddForm.value = true
      }
    } else {
      cancelDragging()
    }

    cleanup()
  }

  // ESC to cancel
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      cancelDragging()
      cleanup()
    }
  }

  function cleanup() {
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('click', handleClick, true)
    document.removeEventListener('keydown', handleKeyDown)
    dragCleanup = null
  }

  dragCleanup = cleanup

  document.addEventListener('mousemove', handleMouseMove)
  // Use capture phase so our click handler fires before others
  document.addEventListener('click', handleClick, true)
  document.addEventListener('keydown', handleKeyDown)
}

// Handle quick add form save
async function handleQuickAddSave(data: Partial<BuilderFormData>) {
  const order = getNextOrderInGeneration(quickAddGeneration.value)

  // Check person count BEFORE saving - we need to know if there are existing persons
  const existingPersonCount = familyPersons.value.length

  // Create pending node with generation
  const created = startNodeCreationWithGeneration(
    400, // x doesn't matter much
    300, // y doesn't matter much
    quickAddGeneration.value,
    order
  )

  // Use effective family ID to ensure persons go to user's tree
  const familyId = effectiveFamilyId.value

  if (created && pendingNode.value) {
    // Update form data
    pendingNode.value.formData = {
      ...defaultFormData,
      ...data,
      familyId: familyId ?? undefined
    }

    // Save immediately and get the new person ID
    const newPersonId = await savePendingNode(familyId ?? undefined)

    // If there were existing persons BEFORE adding this one, show mandatory link modal
    // (first person in family doesn't need to link to anyone)
    if (newPersonId && existingPersonCount > 0) {
      // Refresh to get the new person data and updated familyPersons
      await loadData()

      // Find the newly created person
      const newPerson = allPersons.value.find(p => p.id === newPersonId)

      console.log('[MandatoryLink] New person:', newPerson?.firstName, newPerson?.lastName)
      console.log('[MandatoryLink] Available persons:', familyPersons.value.length)
      console.log('[MandatoryLink] Persons:', familyPersons.value.map(p => `${p.firstName} ${p.lastName} (id:${p.id})`))

      if (newPerson) {
        newlyCreatedPerson.value = newPerson
        newlyCreatedPersonId.value = newPersonId
        showMandatoryLinkModal.value = true
      }
    }
  }

  showQuickAddForm.value = false
}

// Handle copy persons from another tree
async function handleCopyPersons(
  persons: Person[],
  relationships: Relationship[],
  sourcePersonId: number,
  targetGeneration: number,
  connectionType: 'parent' | 'child' | 'spouse'
) {
  console.log('handleCopyPersons called with:', persons.length, 'persons,', relationships.length, 'relationships')
  console.log('Source person ID:', sourcePersonId, 'Target generation:', targetGeneration, 'Connection type:', connectionType)
  console.log('Persons:', persons.map(p => `${p.firstName} ${p.lastName} (id: ${p.id})`))

  const familyId = effectiveFamilyId.value
  if (!familyId) {
    console.error('No family ID to copy persons to')
    return
  }

  console.log('Copying to familyId:', familyId)

  try {
    // Step 1: Calculate relative generations for each person based on relationships
    // Source person is at generation 0 (relative), will be placed at targetGeneration
    const relativeGenerations = new Map<number, number>()
    relativeGenerations.set(sourcePersonId, 0)

    // Helper to get relationship type between two persons
    const getRelType = (id1: number, id2: number): string | null => {
      const rel = relationships.find(r =>
        (r.personId1 === id1 && r.personId2 === id2) ||
        (r.personId1 === id2 && r.personId2 === id1)
      )
      if (!rel) return null
      // Determine direction: is id1 the parent or child?
      if (rel.type === 'parent') {
        return rel.personId1 === id1 ? 'parent' : 'child'
      }
      if (rel.type === 'child') {
        return rel.personId1 === id1 ? 'child' : 'parent'
      }
      return rel.type // spouse
    }

    // BFS to assign relative generations
    const toProcess = [sourcePersonId]
    const processed = new Set<number>()

    while (toProcess.length > 0) {
      const currentId = toProcess.shift()!
      if (processed.has(currentId)) continue
      processed.add(currentId)

      const currentGen = relativeGenerations.get(currentId) ?? 0

      // Find connected persons in our copied set
      for (const person of persons) {
        if (!person.id || processed.has(person.id)) continue

        const relType = getRelType(currentId, person.id)
        if (relType) {
          let newGen = currentGen
          // relType tells us what currentId is TO person.id
          // If currentId is PARENT of person.id, then person.id is a CHILD -> +1 generation
          // If currentId is CHILD of person.id, then person.id is a PARENT -> -1 generation
          if (relType === 'parent') newGen = currentGen + 1  // person is child of current
          else if (relType === 'child') newGen = currentGen - 1  // person is parent of current
          // spouse stays same generation

          if (!relativeGenerations.has(person.id)) {
            relativeGenerations.set(person.id, newGen)
            toProcess.push(person.id)
          }
        }
      }
    }

    console.log('Relative generations:', Object.fromEntries(relativeGenerations))

    // Step 2: Calculate tree order for each generation
    // Start from the NEXT available order for each generation (after existing persons)
    const generationOrderOffsets = new Map<number, number>()

    // Pre-calculate the starting order for each generation that will be used
    const usedGenerations = new Set(relativeGenerations.values())
    for (const relGen of usedGenerations) {
      const actualGen = targetGeneration + relGen
      // Get the next available order AFTER existing persons in this generation
      const startingOrder = getNextOrderInGeneration(actualGen)
      generationOrderOffsets.set(actualGen, startingOrder)
    }

    // Track how many persons we've added to each generation
    const generationAddedCount = new Map<number, number>()

    // Map old IDs to new IDs
    const idMap = new Map<number, number>()

    // Step 3: Copy each person with calculated generation
    for (const person of persons) {
      if (!person.id) continue

      // Calculate actual generation (relative + target)
      const relGen = relativeGenerations.get(person.id) ?? 0
      const actualGeneration = targetGeneration + relGen

      // Calculate order within generation - start from offset and increment
      const baseOrder = generationOrderOffsets.get(actualGeneration) ?? 0
      const addedCount = generationAddedCount.get(actualGeneration) ?? 0
      const currentOrder = baseOrder + addedCount
      generationAddedCount.set(actualGeneration, addedCount + 1)

      // Deep clone anecdotes
      const anecdotesCopy = person.anecdotes && Array.isArray(person.anecdotes)
        ? JSON.parse(JSON.stringify(person.anecdotes))
        : []

      // Create new person with proper generation
      const newPersonId = await personRepository.create({
        firstName: person.firstName || '',
        lastName: person.lastName || '',
        nickname: person.nickname || undefined,
        gender: person.gender,
        birthDate: person.birthDate || undefined,
        deathDate: person.deathDate || undefined,
        birthPlace: person.birthPlace || undefined,
        residenceLocation: person.residenceLocation || undefined,
        residenceLat: person.residenceLat || undefined,
        residenceLng: person.residenceLng || undefined,
        facebookUrl: person.facebookUrl || undefined,
        instagramUrl: person.instagramUrl || undefined,
        bio: person.bio || '',
        anecdotes: anecdotesCopy,
        familyId: familyId,
        treeGeneration: actualGeneration,
        treeOrder: currentOrder,
      })

      idMap.set(person.id, newPersonId)
      console.log(`Copied ${person.firstName} ${person.lastName} -> ID: ${newPersonId}, gen: ${actualGeneration}, order: ${currentOrder}`)
    }

    // Step 4: Copy relationships using new IDs
    for (const rel of relationships) {
      const newPersonId1 = idMap.get(rel.personId1)
      const newPersonId2 = idMap.get(rel.personId2)

      if (newPersonId1 && newPersonId2) {
        await relationshipRepository.create(newPersonId1, newPersonId2, rel.type)
        console.log(`Created relationship: ${newPersonId1} <-> ${newPersonId2} (${rel.type})`)
      }
    }

    // Get the new ID of the source (main copied) person
    const newSourcePersonId = idMap.get(sourcePersonId)

    // Refresh the tree FIRST so we have updated familyPersons
    await loadData()
    showQuickAddForm.value = false

    console.log(`Successfully copied ${persons.length} persons and ${relationships.length} relationships`)

    // Now show the link modal to let user connect to existing tree
    if (newSourcePersonId) {
      // Find the original source person for display
      const sourcePerson = persons.find(p => p.id === sourcePersonId)

      // Determine which generation to look for candidates
      // If connectionType is 'parent' (we added an ancestor), show people one generation BELOW (their children)
      // If connectionType is 'child' (we added a descendant), show people one generation ABOVE (their parents)
      let candidateGeneration: number
      if (connectionType === 'parent') {
        // We added a parent/grandparent, candidates are at the next generation (their children)
        // E.g., added grandpa at gen -2, candidates are at gen -1 (parents = grandpa's children)
        candidateGeneration = targetGeneration + 1
      } else if (connectionType === 'child') {
        // We added a child, candidates are one generation ABOVE (the parents of that child)
        // E.g., added child at gen 1, candidates are at gen 0 (me = child's potential parent)
        candidateGeneration = targetGeneration - 1
      } else {
        // Spouse - same generation
        candidateGeneration = targetGeneration
      }

      // Find candidates - people already in the tree at the candidate generation
      // Exclude the newly copied persons
      const newPersonIds = new Set(idMap.values())

      // Get all existing relationships to check who already has parents
      const existingRelationships = familyRelationships.value

      // Helper to check if person already has a parent of the same "type" we're adding
      const hasExistingParent = (personId: number): boolean => {
        return existingRelationships.some(r => {
          // Check if this person is a CHILD in any relationship
          // personId2 with type 'parent' means personId2 is child of personId1
          if (r.type === 'parent' && r.personId2 === personId) return true
          // personId1 with type 'child' means personId1 is child of personId2
          if (r.type === 'child' && r.personId1 === personId) return true
          return false
        })
      }

      const candidatesRaw = familyPersons.value.filter(p => {
        // Must be at or near the right generation (allow undefined treeGeneration)
        const pGen = p.treeGeneration ?? candidateGeneration
        if (Math.abs(pGen - candidateGeneration) > 1) return false
        // Must not be one of the newly copied persons
        if (p.id && newPersonIds.has(p.id)) return false

        // For 'parent' connectionType (we added an ancestor):
        // Only show candidates who DON'T already have parents
        // This prevents offering to connect grandpa to ALL people at parent level
        if (connectionType === 'parent' && p.id && hasExistingParent(p.id)) {
          return false
        }

        return true
      })

      // Sort candidates: prioritize matching last name with the source person
      const sourceLastName = sourcePerson?.lastName?.toLowerCase() || ''
      const candidates = candidatesRaw.sort((a, b) => {
        const aMatches = a.lastName?.toLowerCase() === sourceLastName
        const bMatches = b.lastName?.toLowerCase() === sourceLastName
        if (aMatches && !bMatches) return -1  // a first (matches)
        if (!aMatches && bMatches) return 1   // b first (matches)
        // Tie-breaker: alphabetical
        const aName = `${a.lastName} ${a.firstName}`.toLowerCase()
        const bName = `${b.lastName} ${b.firstName}`.toLowerCase()
        return aName.localeCompare(bName)
      })

      console.log(`Found ${candidates.length} candidates at generation ${candidateGeneration} for linking`)
      console.log('Candidates:', candidates.map(p => `${p.firstName} ${p.lastName}`))

      // Set up the modal
      linkAfterCopyCopiedPerson.value = sourcePerson || null
      linkAfterCopyNewPersonId.value = newSourcePersonId
      linkAfterCopyConnectionType.value = connectionType
      linkAfterCopyCandidates.value = candidates
      linkAfterCopyTargetGeneration.value = targetGeneration

      // Show modal only if there are candidates OR always show to inform user
      showLinkAfterCopyModal.value = true
    }
  } catch (error) {
    console.error('Failed to copy persons:', error)
  }
}

// Handle person selection
function handleSelectPerson(personId: number) {
  selectPerson(personId)
}

// Show delete confirmation
function handleDeletePerson(personId: number) {
  const person = allPersons.value.find(p => p.id === personId)
  if (person) {
    personToDelete.value = person
    showDeleteConfirm.value = true
  }
}

// Confirm delete
async function confirmDelete() {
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
      selectPerson(null as any)
    }

    // Refresh the tree
    await loadData()

    showDeleteConfirm.value = false
    personToDelete.value = null
  } catch (error) {
    console.error('Failed to delete person:', error)
  }
}

// Cancel delete
function cancelDelete() {
  showDeleteConfirm.value = false
  personToDelete.value = null
}

// Handle person edit (double-click)
function handleEditPerson(personId: number) {
  selectPerson(personId)
  // PersonDetailPanel will handle edit mode
}

// Handle start connection
function handleStartConnection(personId: number, x: number, y: number) {
  if (!canvasRef.value) return

  const person = allPersons.value.find(p => p.id === personId)
  if (!person) return

  connectionFromPerson.value = person
  startConnection(personId, x, y)

  // Add global mouse listeners for connection drag
  const handleMouseMove = (e: MouseEvent) => {
    if (!canvasRef.value || !treeCanvasRef.value) return
    const rect = canvasRef.value.getBoundingClientRect()
    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top
    const svg = treeCanvasRef.value.screenToSvg(screenX, screenY)
    updateConnection(svg.x, svg.y, hoverPersonId.value)
  }

  const handleMouseUp = () => {
    const result = finishConnection()
    if (result) {
      // Valid connection - show modal to select type
      const toPerson = allPersons.value.find(p => p.id === result.toId)
      if (toPerson) {
        connectionToPerson.value = toPerson
        showConnectionModal.value = true
      }
    }

    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    connectionCleanup = null
  }

  document.addEventListener('mousemove', handleMouseMove)
  document.addEventListener('mouseup', handleMouseUp)

  connectionCleanup = () => {
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    connectionCleanup = null
  }
}

// Handle person hover (for connection targeting)
function handleHoverPerson(personId: number | undefined) {
  hoverPersonId.value = personId
}

// Handle drag-to-reorder: update treeOrder for all persons in the generation
async function handleReorderPerson(personId: number, newOrder: number, generation: number) {
  console.log(`[Reorder] Person ${personId} to order ${newOrder} in generation ${generation}`)

  try {
    // Get all persons in this generation, sorted by current order
    const personsInGen = familyPersons.value
      .filter(p => p.treeGeneration === generation)
      .sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))

    // Remove the moved person from the list
    const movedPerson = personsInGen.find(p => p.id === personId)
    if (!movedPerson) return

    const otherPersons = personsInGen.filter(p => p.id !== personId)

    // Insert at new position
    otherPersons.splice(newOrder, 0, movedPerson)

    // Update all treeOrder values
    for (let i = 0; i < otherPersons.length; i++) {
      const person = otherPersons[i]
      if (person.id && person.treeOrder !== i) {
        await personRepository.update(person.id, { treeOrder: i })
        console.log(`[Reorder] Updated ${person.firstName} ${person.lastName} to order ${i}`)
      }
    }

    // Reload data to reflect changes
    await loadData()
  } catch (error) {
    console.error('Failed to reorder person:', error)
  }
}

// Handle connection type selection
async function handleConnectionTypeSelect(type: ConnectionType) {
  if (connectionFromPerson.value?.id && connectionToPerson.value?.id) {
    await createConnection(connectionFromPerson.value.id, connectionToPerson.value.id, type)
    // Refresh data to show new connection (don't auto-recalculate to preserve manual order)
    await loadData()
  }

  showConnectionModal.value = false
  connectionFromPerson.value = null
  connectionToPerson.value = null
}

// Handle connection modal close
function handleConnectionModalClose() {
  showConnectionModal.value = false
  connectionFromPerson.value = null
  connectionToPerson.value = null
}

// Handle link after copy modal close
function handleLinkAfterCopyClose() {
  showLinkAfterCopyModal.value = false
  linkAfterCopyCopiedPerson.value = null
  linkAfterCopyNewPersonId.value = null
  linkAfterCopyCandidates.value = []
}

// Handle linking from the after-copy modal
async function handleLinkAfterCopy(selectedPersonIds: number[], relationshipType: 'parent' | 'child' | 'spouse') {
  const newPersonId = linkAfterCopyNewPersonId.value
  if (!newPersonId || selectedPersonIds.length === 0) {
    handleLinkAfterCopyClose()
    return
  }

  console.log('Creating links:', selectedPersonIds, 'with type:', relationshipType, 'for new person:', newPersonId)

  try {
    for (const candidateId of selectedPersonIds) {
      // Determine the correct relationship direction
      // If we copied a PARENT, and candidates are their children:
      //   newPersonId (parent) is PARENT OF candidateId (child)
      //   So we create: (newPersonId, candidateId, 'parent') meaning newPersonId is parent of candidateId
      // If we copied a CHILD, and candidates are siblings:
      //   They should share parents - but for simplicity we don't auto-link siblings
      //   Instead, user should connect the child to their parent

      if (relationshipType === 'parent') {
        // newPerson is a parent/ancestor (e.g., grandpa), candidates are their children (e.g., my parents)
        // Create parent relationship: newPersonId is parent of candidateId
        await relationshipRepository.create(newPersonId, candidateId, 'parent')
        console.log(`Created: ${newPersonId} is parent of ${candidateId}`)
      } else if (relationshipType === 'child') {
        // newPerson is a child/descendant, candidates are potential parents of that child
        // candidateId (existing person like me) is parent of newPersonId (new child)
        await relationshipRepository.create(candidateId, newPersonId, 'parent')
        console.log(`Created: ${candidateId} is parent of ${newPersonId}`)
      } else {
        // Spouse relationship
        await relationshipRepository.create(newPersonId, candidateId, 'spouse')
        console.log(`Created spouse: ${newPersonId} <-> ${candidateId}`)
      }
    }

    // Refresh tree to show new connections (don't auto-recalculate to preserve manual order)
    await loadData()
  } catch (error) {
    console.error('Failed to create links:', error)
  }

  handleLinkAfterCopyClose()
}

// Handle reorganize button - recalculate tree layout
async function handleReorganize() {
  await recalculateTreeLayout()
}

// Handle repair button - recompute treeGeneration from relationships
async function handleRepairGenerations() {
  if (!currentFamilyId.value) return
  await repairFamilyGenerations(currentFamilyId.value)
}

// Handle mandatory link modal - create connection(s) - supports multi-select
async function handleMandatoryLink(targetPersonIds: number[], relationshipType: 'parent' | 'child' | 'spouse') {
  const newPersonId = newlyCreatedPersonId.value
  if (!newPersonId || targetPersonIds.length === 0) {
    handleMandatoryLinkClose()
    return
  }

  console.log('Creating mandatory links:', newPersonId, '->', targetPersonIds, 'as', relationshipType)

  try {
    for (const targetPersonId of targetPersonIds) {
      // Create the relationship based on the type
      if (relationshipType === 'parent') {
        // newPerson is PARENT of targetPerson
        await relationshipRepository.create(newPersonId, targetPersonId, 'parent')
      } else if (relationshipType === 'child') {
        // newPerson is CHILD of targetPerson, so targetPerson is parent
        await relationshipRepository.create(targetPersonId, newPersonId, 'parent')
      } else {
        // Spouse relationship
        await relationshipRepository.create(newPersonId, targetPersonId, 'spouse')
      }
      console.log(`Created: ${newPersonId} -> ${relationshipType} -> ${targetPersonId}`)
    }

    // Refresh tree to show new connections (don't auto-recalculate to preserve manual order)
    await loadData()
  } catch (error) {
    console.error('Failed to create mandatory link:', error)
  }

  handleMandatoryLinkClose()
}

// Handle mandatory link modal cancel - delete the person
async function handleMandatoryLinkCancelAndDelete() {
  const personId = newlyCreatedPersonId.value
  if (!personId) {
    handleMandatoryLinkClose()
    return
  }

  console.log('Deleting unlinked person:', personId)

  try {
    // Delete the person (no relationships to delete since they weren't connected)
    await personRepository.delete(personId)

    // Refresh tree
    await loadData()
  } catch (error) {
    console.error('Failed to delete unlinked person:', error)
  }

  handleMandatoryLinkClose()
}

// Close mandatory link modal
function handleMandatoryLinkClose() {
  showMandatoryLinkModal.value = false
  newlyCreatedPerson.value = null
  newlyCreatedPersonId.value = null
}

// Exit builder and go back to tree
function handleExitBuilder() {
  exitBuilderMode(true)
  router.push('/')
}
</script>

<template>
  <div class="simple-tree-builder" :class="{ dark: isDark }">
    <!-- Header -->
    <header class="builder-header">
      <div class="header-left">
        <button class="back-btn" @click="handleExitBuilder" :title="t('nav.backToHome')">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>
        <div class="header-title">
          <h1>{{ currentFamilyName || t('builder.familyTree') }}</h1>
          <span class="person-count">{{ familyPersons.length }} {{ t('builder.person') }}</span>
        </div>
      </div>
      <div class="header-right">
        <!-- Delete button - shown when a person is selected -->
        <button
          v-if="selectedPersonId"
          class="delete-btn"
          @click="handleDeletePerson(selectedPersonId)"
          :title="t('builder.deletePerson')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            <line x1="10" y1="11" x2="10" y2="17"/>
            <line x1="14" y1="11" x2="14" y2="17"/>
          </svg>
          {{ t('builder.delete') }}
        </button>
        <router-link to="/" class="home-btn" :title="t('nav.home')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </router-link>
      </div>
    </header>

    <!-- Main canvas area -->
    <div ref="canvasRef" class="canvas-area">
      <SimpleTreeCanvas
        ref="treeCanvasRef"
        :persons="familyPersons"
        :relationships="familyRelationships"
        :profile-pictures="profilePictures"
        :selected-person-id="selectedPersonId"
        :is-builder-mode="isBuilderMode"
        :is-dragging-new-node="isDraggingNewNode"
        :dragging-node="draggingNode"
        :is-connecting="isConnecting"
        :connection-drag="connectionDrag"
        :generation-zones="generationZones"
        :active-tool="activeTool"
        @select-person="handleSelectPerson"
        @edit-person="handleEditPerson"
        @start-connection="handleStartConnection"
        @hover-person="handleHoverPerson"
        @reorder-person="handleReorderPerson"
      />
    </div>

    <!-- Builder toolbar -->
    <BuilderToolbar
      :active-tool="activeTool"
      :is-builder-mode="isBuilderMode"
      @update:active-tool="handleToolChange"
      @exit-builder="handleExitBuilder"
      @start-drag-new="handleStartDragNew"
      @reorganize="handleReorganize"
      @repair-generations="handleRepairGenerations"
    />

    <!-- Quick add form -->
    <!-- Note: No initial-last-name - user should always enter the correct surname -->
    <!-- This prevents relatives with different surnames (e.g., Stankovic) from being saved as Vidanovic -->
    <QuickAddForm
      :is-open="showQuickAddForm"
      :generation="quickAddGeneration"
      :family-id="effectiveFamilyId ?? undefined"
      @close="showQuickAddForm = false"
      @save="handleQuickAddSave"
      @copy-persons="handleCopyPersons"
    />

    <!-- Connection type modal -->
    <ConnectionTypeModal
      :is-open="showConnectionModal"
      :from-person="connectionFromPerson"
      :to-person="connectionToPerson"
      @close="handleConnectionModalClose"
      @select="handleConnectionTypeSelect"
    />

    <!-- Link after copy modal -->
    <LinkAfterCopyModal
      :show="showLinkAfterCopyModal"
      :copied-person="linkAfterCopyCopiedPerson"
      :new-person-id="linkAfterCopyNewPersonId"
      :connection-type="linkAfterCopyConnectionType"
      :candidate-persons="linkAfterCopyCandidates"
      :generation="linkAfterCopyTargetGeneration"
      @close="handleLinkAfterCopyClose"
      @link="handleLinkAfterCopy"
    />

    <!-- Mandatory link modal (for newly created persons) -->
    <MandatoryLinkModal
      :show="showMandatoryLinkModal"
      :new-person="newlyCreatedPerson"
      :new-person-id="newlyCreatedPersonId"
      :available-persons="familyPersons.filter(p => p.id !== newlyCreatedPersonId)"
      :relationships="familyRelationships"
      @close="handleMandatoryLinkClose"
      @link="handleMandatoryLink"
      @cancel-and-delete="handleMandatoryLinkCancelAndDelete"
    />

    <!-- Connections sidebar -->
    <ConnectionsSidebar
      :persons="familyPersons"
      :relationships="allRelationships"
      :selected-person-id="selectedPersonId"
      @select-person="handleSelectPerson"
    />

    <!-- Person detail panel is handled globally in App.vue (disabled in builder mode) -->

    <!-- Delete confirmation modal -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="showDeleteConfirm" class="delete-modal-backdrop" @click.self="cancelDelete">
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
              <button class="cancel-btn" @click="cancelDelete">Otkaži</button>
              <button class="confirm-delete-btn" @click="confirmDelete">Obriši</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.simple-tree-builder {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #f8fafc;
  overflow: hidden;
}

.builder-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  z-index: 100;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.back-btn {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #f1f5f9;
  border-radius: 10px;
  color: #64748b;
  cursor: pointer;
}

.back-btn:hover {
  background: #e2e8f0;
  color: #334155;
}

.header-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.header-title h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #1e293b;
}

.person-count {
  font-size: 12px;
  color: #94a3b8;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.home-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: linear-gradient(135deg, #dbeafe 0%, #e0e7ff 100%);
  color: #3b82f6;
  border-radius: 50%;
  text-decoration: none;
  transition: opacity 0.15s ease;
}

.home-btn:hover {
  opacity: 0.8;
}

.delete-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: none;
  background: #fef2f2;
  color: #dc2626;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.delete-btn:hover {
  background: #fee2e2;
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

.cancel-btn {
  padding: 12px 24px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.cancel-btn:hover {
  background: #f8fafc;
  color: #334155;
}

.confirm-delete-btn {
  padding: 12px 24px;
  border: none;
  background: #dc2626;
  color: #ffffff;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.confirm-delete-btn:hover {
  background: #b91c1c;
}

/* Fade transition */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.canvas-area {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: #f1f5f9;
}

/* Dark mode - follows app theme via :root.dark class */
:root.dark .simple-tree-builder {
  background: #0f172a;
}

:root.dark .builder-header {
  background: #1e293b;
  border-color: #334155;
}

:root.dark .back-btn {
  background: #334155;
  color: #94a3b8;
}

:root.dark .back-btn:hover {
  background: #475569;
  color: #f1f5f9;
}

:root.dark .header-title h1 {
  color: #f1f5f9;
}

:root.dark .person-count {
  color: #64748b;
}

:root.dark .home-btn {
  background: linear-gradient(135deg, #1e3a5f 0%, #312e81 100%);
  color: #60a5fa;
}

:root.dark .canvas-area {
  background: #0f172a;
}

:root.dark .delete-btn {
  background: #450a0a;
  color: #fca5a5;
}

:root.dark .delete-btn:hover {
  background: #7f1d1d;
}

:root.dark .delete-modal {
  background: #1e293b;
}

:root.dark .delete-modal-icon {
  background: #450a0a;
}

:root.dark .delete-modal h3 {
  color: #f1f5f9;
}

:root.dark .delete-modal p {
  color: #94a3b8;
}

:root.dark .delete-modal p strong {
  color: #f1f5f9;
}

:root.dark .cancel-btn {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

:root.dark .cancel-btn:hover {
  background: #475569;
  color: #f1f5f9;
}

/* CSS Variables for colors */
:root {
  --color-male: #60a5fa;
  --color-female: #f472b6;
  --color-neutral: #9ca3af;
}
</style>
