import { ref, computed } from 'vue'
import type { PendingNode, PendingConnection, ConnectionType, BuilderTool, BuilderFormData } from '../types/treeBuilder'
import { defaultFormData } from '../types/treeBuilder'
import type { Person, RelationshipType } from '../types'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { syncPersonToLifeEvents } from '../services/lifeEventSync'
import { useFamilyTree } from './useFamilyTree'

// Global state (singleton)
const isBuilderMode = ref(false)
const activeTool = ref<BuilderTool>('add')
const pendingNode = ref<PendingNode | null>(null)
const pendingConnections = ref<PendingConnection[]>([])
const isTargetingMode = ref(false)
const targetingType = ref<ConnectionType | null>(null)
const validTargetIds = ref<number[]>([])
const isSaving = ref(false)
const isNewFamilyMode = ref(false) // When creating a brand new family from scratch

export function useTreeBuilder() {
  const { currentFamilyName, currentFamilyId, allPersons, refresh } = useFamilyTree()

  // Generate a temporary ID for pending nodes
  const generateTempId = () => `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  // Derive familyId from father connection (patrilineal inheritance)
  function deriveFamilyIdFromConnections(): number | undefined {
    // Find parent connection where target is male (father)
    const fatherConnection = pendingConnections.value.find(conn => {
      if (conn.type !== 'parent') return false
      const parent = allPersons.value.find(p => p.id === conn.targetPersonId)
      return parent?.gender === 'male'
    })

    if (fatherConnection) {
      const father = allPersons.value.find(p => p.id === fatherConnection.targetPersonId)
      return father?.familyId
    }

    return undefined
  }

  // Check if there's unsaved work
  const hasUnsavedWork = computed(() => {
    return pendingNode.value !== null
  })

  // Check if we're editing an existing person
  const isEditingExisting = computed(() => {
    return pendingNode.value?.existingPersonId !== undefined
  })

  // Check if pending node has minimum required data
  const canShowHotspots = computed(() => {
    if (!pendingNode.value) return false
    const form = pendingNode.value.formData
    return (
      form.firstName.trim() !== '' &&
      form.lastName.trim() !== '' &&
      form.gender !== ''
    )
  })

  // Check if we can save (for new nodes, need generation placement OR connection; for edits, just valid data)
  const canSave = computed(() => {
    if (!pendingNode.value) return false
    const form = pendingNode.value.formData

    // For editing existing persons, only require firstName and lastName (gender may be missing in old data)
    if (isEditingExisting.value) {
      return form.firstName.trim() !== '' && form.lastName.trim() !== ''
    }

    // For new nodes, require all basic fields including gender
    if (!canShowHotspots.value) return false

    // NEW: If node has generation placement (from drag-and-drop), it's valid
    if (pendingNode.value.treeGeneration !== undefined) return true

    // For new family mode, we don't require connections (first person can be standalone)
    if (isNewFamilyMode.value) return true
    // For empty families (no persons yet), allow saving first person without connections
    if (allPersons.value.length === 0) return true
    // For new nodes in existing family, require at least one connection
    return pendingConnections.value.length > 0
  })

  // Enter builder mode
  function enterBuilderMode() {
    isBuilderMode.value = true
    activeTool.value = 'select' // Default to selection tool
  }

  // Exit builder mode with optional discard confirmation
  function exitBuilderMode(force = false): boolean {
    if (!force && hasUnsavedWork.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Are you sure you want to exit builder mode?'
      )
      if (!confirmed) return false
    }

    // Clear all builder state
    cancelPendingNode()
    activeTool.value = 'select'
    isBuilderMode.value = false
    isNewFamilyMode.value = false
    return true
  }

  // Enter new family mode (for creating brand new families)
  // Auto-creates a pending node with lastName pre-filled from family name
  function enterNewFamilyMode() {
    isNewFamilyMode.value = true
    enterBuilderMode()
    activeTool.value = 'add' // Default to add tool for new families

    // Auto-create the pending node with lastName pre-filled from family name
    pendingNode.value = {
      tempId: generateTempId(),
      x: 400,  // Position doesn't matter much - form will open
      y: 300,
      formData: {
        ...defaultFormData,
        firstName: '',
        lastName: currentFamilyName.value || '',
        familyId: currentFamilyId.value ?? undefined
      }
    }
    pendingConnections.value = []
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Exit new family mode (but stay in builder mode if desired)
  function exitNewFamilyMode() {
    isNewFamilyMode.value = false
  }

  // Set active tool
  function setActiveTool(tool: BuilderTool) {
    if (hasUnsavedWork.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Discard and switch tools?'
      )
      if (!confirmed) return
      cancelPendingNode()
    }
    activeTool.value = tool
  }

  // Start creating a new node at the given position
  function startNodeCreation(x: number, y: number) {
    // If there's already a pending node, confirm discard
    if (pendingNode.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Discard and create a new person?'
      )
      if (!confirmed) return
    }

    pendingNode.value = {
      tempId: generateTempId(),
      x,
      y,
      formData: {
        ...defaultFormData,
        lastName: currentFamilyName.value || '',
        familyId: currentFamilyId.value ?? undefined
      }
    }
    pendingConnections.value = []
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Start creating a new node with generation placement from drag-and-drop
  function startNodeCreationWithGeneration(x: number, y: number, generation: number, order?: number) {
    // If there's already a pending node, confirm discard
    if (pendingNode.value) {
      const confirmed = window.confirm(
        'Imaš nesačuvane promene. Odbaciti i kreirati novu osobu?'
      )
      if (!confirmed) return false
    }

    pendingNode.value = {
      tempId: generateTempId(),
      x,
      y,
      treeGeneration: generation,
      treeOrder: order,
      formData: {
        ...defaultFormData,
        lastName: currentFamilyName.value || '',
        familyId: currentFamilyId.value ?? undefined
      }
    }
    pendingConnections.value = []
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
    return true
  }

  // Start creating a new node as a relative of an existing person
  // connectionType: what the NEW person is to the existing person
  // - 'parent': new person is PARENT of existingPerson
  // - 'child': new person is CHILD of existingPerson
  // - 'spouse': new person is SPOUSE of existingPerson
  function startNodeCreationFromExisting(
    existingPersonId: number,
    connectionType: ConnectionType,
    existingNodeX: number,
    existingNodeY: number
  ) {
    const existingPerson = allPersons.value.find(p => p.id === existingPersonId)
    if (!existingPerson) return

    // If there's already a pending node, confirm discard
    if (pendingNode.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Discard and create a new person?'
      )
      if (!confirmed) return
    }

    // Calculate position offset based on connection type and gender
    // Convention: women have spouse on LEFT, men have spouse on RIGHT
    const OFFSET_Y = 150  // Vertical offset for parent/child
    const OFFSET_X = 180  // Horizontal offset for spouse

    let newX = existingNodeX
    let newY = existingNodeY

    if (connectionType === 'parent') {
      newY = existingNodeY - OFFSET_Y
    } else if (connectionType === 'child') {
      newY = existingNodeY + OFFSET_Y
    } else if (connectionType === 'spouse') {
      // Women: spouse goes LEFT, Men: spouse goes RIGHT
      newX = existingPerson.gender === 'male'
        ? existingNodeX + OFFSET_X
        : existingNodeX - OFFSET_X
    }

    // Determine default lastName based on relationship
    let defaultLastName = ''
    if (connectionType === 'child') {
      // Child inherits father's lastName (if existing person is male) or keeps family name
      defaultLastName = existingPerson.gender === 'male'
        ? existingPerson.lastName
        : currentFamilyName.value || ''
    } else if (connectionType === 'parent') {
      // Parent might share lastName with child (if parent is male in patrilineal system)
      defaultLastName = existingPerson.lastName || currentFamilyName.value || ''
    } else if (connectionType === 'spouse') {
      // Spouse starts with empty lastName (will be filled by user)
      defaultLastName = ''
    }

    // Auto-set gender for spouse (opposite of existing person)
    let defaultGender: 'male' | 'female' | '' = ''
    if (connectionType === 'spouse' && existingPerson.gender) {
      defaultGender = existingPerson.gender === 'male' ? 'female' : 'male'
    }

    // Create the pending node
    pendingNode.value = {
      tempId: generateTempId(),
      x: newX,
      y: newY,
      formData: {
        ...defaultFormData,
        lastName: defaultLastName,
        gender: defaultGender,
        familyId: currentFamilyId.value ?? undefined
      }
    }

    // Pre-populate the connection
    // The connection type needs to be INVERTED because:
    // - If we're adding a PARENT of existingPerson, the new person has existingPerson as CHILD
    // - If we're adding a CHILD of existingPerson, the new person has existingPerson as PARENT
    // - If we're adding a SPOUSE, it's symmetric
    let inverseType: ConnectionType
    if (connectionType === 'parent') {
      inverseType = 'child'  // New person (parent) has existing person as child
    } else if (connectionType === 'child') {
      inverseType = 'parent'  // New person (child) has existing person as parent
    } else {
      inverseType = 'spouse'  // Symmetric
    }

    const targetName = `${existingPerson.firstName} ${existingPerson.lastName}`.trim()
    pendingConnections.value = [{
      type: inverseType,
      targetPersonId: existingPersonId,
      targetPersonName: targetName
    }]

    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Start creating a child linked to both parents (from marriage hotspot)
  function startChildCreationFromMarriage(
    parent1Id: number,
    parent2Id: number,
    marriageCenterX: number,
    marriageCenterY: number
  ) {
    const parent1 = allPersons.value.find(p => p.id === parent1Id)
    const parent2 = allPersons.value.find(p => p.id === parent2Id)
    if (!parent1 || !parent2) return

    // If there's already a pending node, confirm discard
    if (pendingNode.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Discard and create a new person?'
      )
      if (!confirmed) return
    }

    // Position child below the marriage center
    const OFFSET_Y = 150
    const newX = marriageCenterX
    const newY = marriageCenterY + OFFSET_Y

    // Determine lastName from the father (male parent)
    const father = parent1.gender === 'male' ? parent1 : (parent2.gender === 'male' ? parent2 : null)
    const defaultLastName = father?.lastName || parent1.lastName || currentFamilyName.value || ''

    // Create the pending node
    pendingNode.value = {
      tempId: generateTempId(),
      x: newX,
      y: newY,
      formData: {
        ...defaultFormData,
        lastName: defaultLastName,
        familyId: currentFamilyId.value ?? undefined
      }
    }

    // Pre-populate connections to BOTH parents
    // Child has both parents as "parent" type connections
    const parent1Name = `${parent1.firstName} ${parent1.lastName}`.trim()
    const parent2Name = `${parent2.firstName} ${parent2.lastName}`.trim()

    pendingConnections.value = [
      {
        type: 'parent',  // New person (child) has parent1 as parent
        targetPersonId: parent1Id,
        targetPersonName: parent1Name
      },
      {
        type: 'parent',  // New person (child) has parent2 as parent
        targetPersonId: parent2Id,
        targetPersonName: parent2Name
      }
    ]

    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Start editing an existing person
  function startEditingPerson(personId: number) {
    const person = allPersons.value.find(p => p.id === personId)
    if (!person) return

    // If there's already a pending node, confirm discard
    if (pendingNode.value) {
      const confirmed = window.confirm(
        'You have unsaved changes. Discard and edit this person?'
      )
      if (!confirmed) return
    }

    pendingNode.value = {
      tempId: generateTempId(),
      x: 0, // Position doesn't matter for editing
      y: 0,
      existingPersonId: personId,
      formData: {
        firstName: person.firstName || '',
        lastName: person.lastName || '',
        nickname: person.nickname || '',
        gender: person.gender || '',
        birthDate: person.birthDate || '',
        birthDateUnknown: false,
        deathDate: person.deathDate || '',
        deathDateUnknown: false,
        birthPlace: person.birthPlace || '',
        residenceLocation: person.residenceLocation || '',
        residenceLat: person.residenceLat,
        residenceLng: person.residenceLng,
        familyId: person.familyId,
        bio: person.bio || ''
      }
    }
    // For editing, we don't use pending connections - relationships are already in DB
    pendingConnections.value = []
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Update pending node form data
  function updatePendingNode(data: Partial<BuilderFormData>) {
    if (!pendingNode.value) return
    pendingNode.value.formData = {
      ...pendingNode.value.formData,
      ...data
    }
  }

  // Calculate valid targets for a connection type
  function calculateValidTargets(type: ConnectionType): number[] {
    const validIds: number[] = []
    const existingTargetIds = new Set(pendingConnections.value.map(c => c.targetPersonId))

    for (const person of allPersons.value) {
      if (!person.id) continue

      // Skip if already connected
      if (existingTargetIds.has(person.id)) continue

      // For spouse connections, check if not already spouse of pending node
      if (type === 'spouse') {
        const alreadySpouse = pendingConnections.value.some(
          c => c.type === 'spouse' && c.targetPersonId === person.id
        )
        if (!alreadySpouse) {
          validIds.push(person.id)
        }
      } else {
        // For parent/child, any existing person is valid
        validIds.push(person.id)
      }
    }

    return validIds
  }

  // Start targeting mode for a specific connection type
  function startTargeting(type: ConnectionType) {
    if (!canShowHotspots.value) return

    isTargetingMode.value = true
    targetingType.value = type
    validTargetIds.value = calculateValidTargets(type)
  }

  // Cancel targeting mode
  function cancelTargeting() {
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Add a connection to the pending list
  function addConnection(targetId: number) {
    if (!isTargetingMode.value || !targetingType.value) return
    if (!validTargetIds.value.includes(targetId)) return

    const targetPerson = allPersons.value.find(p => p.id === targetId)
    if (!targetPerson) return

    const targetName = `${targetPerson.firstName} ${targetPerson.lastName}`.trim()

    pendingConnections.value.push({
      type: targetingType.value,
      targetPersonId: targetId,
      targetPersonName: targetName
    })

    // Exit targeting mode
    cancelTargeting()
  }

  // Add a connection directly without targeting mode (for form UI)
  function addConnectionDirect(type: ConnectionType, targetId: number) {
    const existingTargetIds = new Set(pendingConnections.value.map(c => c.targetPersonId))

    // Skip if already connected
    if (existingTargetIds.has(targetId)) return false

    // For spouse, check if not already spouse
    if (type === 'spouse') {
      const alreadySpouse = pendingConnections.value.some(
        c => c.type === 'spouse' && c.targetPersonId === targetId
      )
      if (alreadySpouse) return false
    }

    const targetPerson = allPersons.value.find(p => p.id === targetId)
    if (!targetPerson) return false

    const targetName = `${targetPerson.firstName} ${targetPerson.lastName}`.trim()

    pendingConnections.value.push({
      type,
      targetPersonId: targetId,
      targetPersonName: targetName
    })

    return true
  }

  // Remove a connection by index
  function removeConnection(index: number) {
    if (index >= 0 && index < pendingConnections.value.length) {
      pendingConnections.value.splice(index, 1)
    }
  }

  // Link to an existing person instead of creating a new one
  // This creates relationships between the existing person and the pending connections
  // If updateFamilyId is provided, updates the person's familyId as well
  async function linkToExistingPerson(existingPersonId: number, updateFamilyId?: number): Promise<number | null> {
    if (!pendingNode.value) return null
    if (pendingConnections.value.length === 0) return null
    if (isSaving.value) return null

    isSaving.value = true

    try {
      // Update the person's family if requested
      if (updateFamilyId !== undefined) {
        await personRepository.update(existingPersonId, { familyId: updateFamilyId })
      }

      // Create relationships for the existing person
      for (const conn of pendingConnections.value) {
        let relType: RelationshipType
        if (conn.type === 'parent') {
          relType = 'child'  // Existing person is child of target
        } else if (conn.type === 'child') {
          relType = 'parent' // Existing person is parent of target
        } else {
          relType = 'spouse'
        }

        try {
          await relationshipRepository.create(existingPersonId, conn.targetPersonId, relType)
        } catch (error) {
          console.error('Failed to create relationship:', error)
        }
      }

      // Refresh the tree
      await refresh()

      // Clear pending state
      cancelPendingNode()

      return existingPersonId
    } catch (error) {
      console.error('Failed to link to existing person:', error)
      throw error
    } finally {
      isSaving.value = false
    }
  }

  // Save the pending node to the database
  // founderFamilyId: optional familyId for founders (persons without parents)
  async function savePendingNode(founderFamilyId?: number): Promise<number | null> {
    if (!pendingNode.value || !canSave.value) return null
    if (isSaving.value) return null

    isSaving.value = true
    const form = pendingNode.value.formData

    try {
      let personId: number

      if (pendingNode.value.existingPersonId) {
        // Update existing person
        personId = pendingNode.value.existingPersonId

        await personRepository.update(personId, {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          nickname: form.nickname.trim() || undefined,
          gender: form.gender as 'male' | 'female',
          birthDate: form.birthDateUnknown ? undefined : form.birthDate || undefined,
          deathDate: form.deathDateUnknown ? undefined : form.deathDate || undefined,
          birthPlace: form.birthPlace || undefined,
          residenceLocation: form.residenceLocation || undefined,
          residenceLat: form.residenceLat,
          residenceLng: form.residenceLng,
          familyId: form.familyId,
          bio: form.bio
        })

        // Auto-sync person details to life events
        syncPersonToLifeEvents(personId).catch(err =>
          console.error('[lifeEventSync] Failed:', err)
        )
      } else {
        // Determine familyId:
        // - For founders (no parent connections): use founderFamilyId
        // - For non-founders: derive from father connection
        const hasParentConnection = pendingConnections.value.some(conn => conn.type === 'parent')
        const familyId = hasParentConnection
          ? deriveFamilyIdFromConnections()
          : founderFamilyId

        // Create new person
        const personData: Omit<Person, 'id' | 'createdAt' | 'updatedAt'> = {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          nickname: form.nickname.trim() || undefined,
          gender: form.gender as 'male' | 'female',
          birthDate: form.birthDateUnknown ? undefined : form.birthDate || undefined,
          deathDate: form.deathDateUnknown ? undefined : form.deathDate || undefined,
          birthPlace: form.birthPlace || undefined,
          residenceLocation: form.residenceLocation || undefined,
          residenceLat: form.residenceLat,
          residenceLng: form.residenceLng,
          familyId, // From father (if parent connection) or manual selection (if founder)
          bio: form.bio,
          anecdotes: [],
          // Tree position from drag-and-drop placement
          treeGeneration: pendingNode.value!.treeGeneration,
          treeOrder: pendingNode.value!.treeOrder
        }

        personId = await personRepository.create(personData)

        // Auto-sync person details to life events
        syncPersonToLifeEvents(personId).catch(err =>
          console.error('[lifeEventSync] Failed:', err)
        )

        // Create relationships for new person
        for (const conn of pendingConnections.value) {
          let relType: RelationshipType
          if (conn.type === 'parent') {
            relType = 'child'  // New person is child of target
          } else if (conn.type === 'child') {
            relType = 'parent' // New person is parent of target
          } else {
            relType = 'spouse'
          }

          try {
            await relationshipRepository.create(personId, conn.targetPersonId, relType)
          } catch (error) {
            console.error('Failed to create relationship:', error)
          }
        }
      }

      // Refresh the tree
      await refresh()

      // Clear pending state
      cancelPendingNode()

      // After saving first person in new family mode, exit new family mode
      // but stay in builder mode so user can continue adding people
      if (isNewFamilyMode.value) {
        isNewFamilyMode.value = false
      }

      return personId
    } catch (error) {
      console.error('Failed to save:', error)
      throw error
    } finally {
      isSaving.value = false
    }
  }

  // Cancel and discard the pending node
  function cancelPendingNode() {
    pendingNode.value = null
    pendingConnections.value = []
    isTargetingMode.value = false
    targetingType.value = null
    validTargetIds.value = []
  }

  // Update pending node position (for dragging)
  function updatePendingNodePosition(x: number, y: number) {
    if (pendingNode.value) {
      pendingNode.value.x = x
      pendingNode.value.y = y
    }
  }

  return {
    // State
    isBuilderMode,
    activeTool,
    pendingNode,
    pendingConnections,
    isTargetingMode,
    targetingType,
    validTargetIds,
    isSaving,
    isNewFamilyMode,

    // Computed
    hasUnsavedWork,
    isEditingExisting,
    canShowHotspots,
    canSave,

    // Actions
    enterBuilderMode,
    exitBuilderMode,
    enterNewFamilyMode,
    exitNewFamilyMode,
    setActiveTool,
    startNodeCreation,
    startNodeCreationWithGeneration,
    startNodeCreationFromExisting,
    startChildCreationFromMarriage,
    startEditingPerson,
    updatePendingNode,
    updatePendingNodePosition,
    startTargeting,
    cancelTargeting,
    addConnection,
    addConnectionDirect,
    removeConnection,
    savePendingNode,
    linkToExistingPerson,
    cancelPendingNode
  }
}
