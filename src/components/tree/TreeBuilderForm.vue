<script setup lang="ts">
import { ref, watch, computed, onMounted } from 'vue'
import { useTreeBuilder } from '../../composables/useTreeBuilder'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { geocodingService, type GeocodedLocation } from '../../services/geocodingService'
import { familyRepository } from '../../db/repositories/FamilyRepository'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import { tagRepository } from '../../db/repositories/TagRepository'
import { photoRepository } from '../../db/repositories/PhotoRepository'
import { getDisplayName, relationshipLabels } from '../../types'
import type { Family, Person, Relationship, Tag } from '../../types'
import BioWizardModal from '../person/BioWizardModal.vue'

const {
  pendingNode,
  pendingConnections,
  isTargetingMode,
  targetingType,
  isEditingExisting,
  canSave,
  isSaving,
  updatePendingNode,
  removeConnection,
  cancelTargeting,
  addConnectionDirect,
  savePendingNode,
  linkToExistingPerson,
  cancelPendingNode
} = useTreeBuilder()

const emit = defineEmits<{
  (e: 'saved', personId: number): void
  (e: 'cancelled'): void
  (e: 'deleted', personId: number): void
  (e: 'navigate-to-person', personId: number): void
}>()

// Get refresh from useFamilyTree for reloading after relationship changes
const { refresh, allPersons: familyPersons, profilePictures, currentFamilyId, currentFamilyName } = useFamilyTree()

// Progressive form sections (Stripe-style for new persons)
type SectionName = 'basic' | 'dates' | 'places' | 'family' | 'connections' | 'relationships'
const sectionOrder: SectionName[] = ['basic', 'dates', 'places', 'family', 'connections']
const currentSection = ref<SectionName>('basic')
const completedSections = ref<Set<SectionName>>(new Set())

// For editing existing persons, use traditional expandable sections
const expandedSections = ref({
  basic: true,
  dates: false,
  places: false,
  family: true,
  connections: true,
  relationships: true
})

// Bio Wizard
const showBioWizard = ref(false)

function handleBioGenerated(bio: string) {
  const current = form.value?.bio || ''
  if (current.trim()) {
    updateField('bio', current.trim() + '\n\n' + bio)
  } else {
    updateField('bio', bio)
  }
  showBioWizard.value = false
}

// Check if a section is the current active one (for new person flow)
function isSectionActive(section: SectionName): boolean {
  if (isEditingExisting.value) return expandedSections.value[section]
  return currentSection.value === section
}

// Check if a section is completed
function isSectionCompleted(section: SectionName): boolean {
  if (isEditingExisting.value) return false
  return completedSections.value.has(section)
}

// Check if a section is locked (can't be accessed yet)
function isSectionLocked(section: SectionName): boolean {
  if (isEditingExisting.value) return false
  const currentIndex = sectionOrder.indexOf(currentSection.value)
  const sectionIndex = sectionOrder.indexOf(section)
  return sectionIndex > currentIndex && !completedSections.value.has(section)
}

// Section completion checks
const isBasicComplete = computed(() => {
  const f = form.value
  return !!(f?.firstName?.trim() && f?.lastName?.trim() && f?.gender)
})

const isDatesComplete = computed(() => true) // Optional section, always completable

const isPlacesComplete = computed(() => true) // Optional section, always completable

const isFamilyComplete = computed(() => {
  if (!isFounder.value) return true // Auto-derived from father
  return !!selectedFounderFamilyId.value || founderNoFamily.value
})

const isConnectionsComplete = computed(() => {
  // For founders with family set (or explicitly no family), connections are optional
  if (isFounder.value && (selectedFounderFamilyId.value || founderNoFamily.value)) return true
  // For non-founders, need at least one connection
  return pendingConnections.value.length > 0
})

// Get completion status for a section
function canCompleteSection(section: SectionName): boolean {
  switch (section) {
    case 'basic': return isBasicComplete.value
    case 'dates': return isDatesComplete.value
    case 'places': return isPlacesComplete.value
    case 'family': return isFamilyComplete.value
    case 'connections': return isConnectionsComplete.value
    default: return false
  }
}

// Section summaries for collapsed state
const basicSummary = computed(() => {
  const f = form.value
  if (!f?.firstName || !f?.lastName) return ''
  const name = f.nickname ? `${f.firstName} "${f.nickname}" ${f.lastName}` : `${f.firstName} ${f.lastName}`
  const gender = f.gender === 'male' ? 'Male' : f.gender === 'female' ? 'Female' : ''
  return `${name}${gender ? ` · ${gender}` : ''}`
})

const datesSummary = computed(() => {
  const f = form.value
  const parts: string[] = []
  if (f?.birthDate) {
    const year = f.birthDate.split('-')[0]
    parts.push(`Born ${year}`)
  } else if (f?.birthDateUnknown) {
    parts.push('Birth unknown')
  }
  if (f?.deathDate) {
    const year = f.deathDate.split('-')[0]
    parts.push(`Died ${year}`)
  } else if (f?.deathDateUnknown) {
    parts.push('Death unknown')
  }
  return parts.length > 0 ? parts.join(' · ') : 'No dates set'
})

const placesSummary = computed(() => {
  const f = form.value
  const parts: string[] = []
  if (f?.birthPlace) parts.push(f.birthPlace)
  if (f?.residenceLocation) parts.push(`Lives: ${f.residenceLocation}`)
  return parts.length > 0 ? parts.join(' · ') : 'No places set'
})

const familySummary = computed(() => {
  if (derivedFamilyInfo.value.familyName) {
    return `${derivedFamilyInfo.value.familyName} family`
  }
  if (founderNoFamily.value) {
    return 'Unknown family'
  }
  return 'No family set'
})

const connectionsSummary = computed(() => {
  const count = pendingConnections.value.length
  if (count === 0) return 'No connections'
  return `${count} connection${count > 1 ? 's' : ''}`
})

// Get summary for a section
function getSectionSummary(section: SectionName): string {
  switch (section) {
    case 'basic': return basicSummary.value
    case 'dates': return datesSummary.value
    case 'places': return placesSummary.value
    case 'family': return familySummary.value
    case 'connections': return connectionsSummary.value
    default: return ''
  }
}

// Advance to next section
function advanceSection() {
  const currentIndex = sectionOrder.indexOf(currentSection.value)
  completedSections.value.add(currentSection.value)

  // Find next section
  let nextIndex = currentIndex + 1

  // Skip family section if not a founder (family is auto-derived)
  if (sectionOrder[nextIndex] === 'family' && !isFounder.value) {
    completedSections.value.add('family')
    nextIndex++
  }

  if (nextIndex < sectionOrder.length) {
    currentSection.value = sectionOrder[nextIndex]
  }
}

// Go back to edit a completed section
function editSection(section: SectionName) {
  if (isEditingExisting.value) {
    // Toggle for editing mode
    expandedSections.value[section] = !expandedSections.value[section]
  } else if (completedSections.value.has(section) || section === currentSection.value) {
    currentSection.value = section
  }
}

// Section labels
function getSectionLabel(section: SectionName): string {
  switch (section) {
    case 'basic': return 'Basic Info'
    case 'dates': return 'Dates'
    case 'places': return 'Places & Bio'
    case 'family': return 'Birth Family'
    case 'connections': return 'Connections'
    case 'relationships': return 'Relationships'
    default: return section
  }
}

// Relationships state (for editing existing persons)
const existingRelationships = ref<Relationship[]>([])
const isLoadingRelationships = ref(false)
const isDeletingPerson = ref(false)

// Profile picture state (for editing existing persons)
const personTags = ref<Array<Tag & { photoUrl?: string }>>([])
const currentProfilePicUrl = ref<string | null>(null)
const currentProfileTagId = ref<number | null>(null)
const isLoadingTags = ref(false)
const showProfilePicturePicker = ref(false)
const showUploadPhoto = ref(false)
const uploadingPhoto = ref(false)
const newPhotoFile = ref<File | null>(null)
const newPhotoPreview = ref<string | null>(null)
const newPhotoDate = ref('')
const newPhotoLocation = ref('')
const newPhotoDescription = ref('')
const photoFileInput = ref<HTMLInputElement | null>(null)

// Location search state
const locationSuggestions = ref<GeocodedLocation[]>([])
const isSearchingLocation = ref(false)
const showLocationSuggestions = ref(false)
let locationSearchTimeout: ReturnType<typeof setTimeout> | null = null

// Family state
const familiesWithFounders = ref<Array<{ family: Family; founder: Person | null }>>([])
const familySearch = ref('')
const showFamilyDropdown = ref(false)
const selectedFounderFamilyId = ref<number | undefined>(undefined)
const founderNoFamily = ref(false) // Track when "No family / Unknown" is intentionally selected
const founderFamilyHighlightIndex = ref(-1) // For keyboard navigation

// Editing family state (for existing persons)
const editingFamilyId = ref<number | undefined>(undefined)
const editingFamilySearch = ref('')
const showEditingFamilyDropdown = ref(false)
const isUpdatingFamily = ref(false)
const editingFamilyHighlightIndex = ref(-1) // For keyboard navigation

// Check if person is a founder (no parent connections - needs manual family selection)
const isFounder = computed(() => {
  const hasParentConnection = pendingConnections.value.some(conn => conn.type === 'parent')
  return !hasParentConnection
})

// Derived family info - either from father or manual selection for founders
const derivedFamilyInfo = computed(() => {
  // If founder, use manually selected family
  if (isFounder.value) {
    if (selectedFounderFamilyId.value) {
      const family = familiesWithFounders.value.find(f => f.family.id === selectedFounderFamilyId.value)
      return {
        familyId: selectedFounderFamilyId.value,
        familyName: family?.family.name,
        familyOrigin: family?.family.birthPlace,
        message: undefined,
        isFounder: true,
        hasMother: false
      }
    }
    return {
      familyId: undefined,
      familyName: undefined,
      message: 'Select or create a family for this person.',
      isFounder: true,
      hasMother: false
    }
  }

  // Find parent connection where target is male (father)
  const fatherConnection = pendingConnections.value.find(conn => {
    if (conn.type !== 'parent') return false
    const parent = allPersonsCache.value.find(p => p.id === conn.targetPersonId)
    return parent?.gender === 'male'
  })

  if (!fatherConnection) {
    // Has parent connection but no father (only mother)
    const motherConnection = pendingConnections.value.find(conn => conn.type === 'parent')
    if (motherConnection) {
      const mother = allPersonsCache.value.find(p => p.id === motherConnection.targetPersonId)
      return {
        familyId: undefined,
        familyName: undefined,
        message: 'Family determined by father. Add father to set family.',
        isFounder: false,
        hasMother: true,
        motherName: mother ? `${mother.firstName} ${mother.lastName}` : undefined
      }
    }
  }

  const father = allPersonsCache.value.find(p => p.id === fatherConnection?.targetPersonId)
  if (!father?.familyId) {
    return {
      familyId: undefined,
      familyName: undefined,
      message: `Father (${father?.firstName} ${father?.lastName}) has no family assigned.`,
      isFounder: false,
      hasMother: false
    }
  }

  const family = familiesWithFounders.value.find(f => f.family.id === father.familyId)
  return {
    familyId: father.familyId,
    familyName: family?.family.name,
    familyOrigin: family?.family.birthPlace,
    message: undefined,
    isFounder: false,
    hasMother: false
  }
})

// Filtered families for founder selection
const filteredFamilies = computed(() => {
  const search = familySearch.value.trim().toLowerCase()
  if (!search) return familiesWithFounders.value
  return familiesWithFounders.value.filter(({ family }) =>
    family.name.toLowerCase().includes(search) ||
    family.birthPlace?.toLowerCase().includes(search)
  )
})

// Family selection handlers for founders
function selectFounderFamily(familyData: { family: Family; founder: Person | null }) {
  selectedFounderFamilyId.value = familyData.family.id
  familySearch.value = familyData.family.name
  founderNoFamily.value = false
  showFamilyDropdown.value = false
}

function selectFounderNoFamily() {
  selectedFounderFamilyId.value = undefined
  familySearch.value = ''
  founderNoFamily.value = true
  showFamilyDropdown.value = false
}

function clearFounderFamily() {
  selectedFounderFamilyId.value = undefined
  familySearch.value = ''
  founderNoFamily.value = false
}

async function createFounderFamily() {
  if (!familySearch.value.trim()) return

  try {
    const newFamilyName = familySearch.value.trim().toUpperCase()
    const newFamilyId = await familyRepository.create({
      name: newFamilyName,
    })

    // Refresh families list
    familiesWithFounders.value = await familyRepository.getAllWithFounders()

    // Select the new family
    selectedFounderFamilyId.value = newFamilyId
    showFamilyDropdown.value = false
  } catch (error) {
    console.error('Failed to create family:', error)
  }
}

function openFamilyDropdown() {
  showFamilyDropdown.value = true
  founderFamilyHighlightIndex.value = 0
}

function hideFamilyDropdown() {
  setTimeout(() => {
    showFamilyDropdown.value = false
    founderFamilyHighlightIndex.value = -1
  }, 200)
}

// Keyboard navigation for founder family dropdown
function handleFounderFamilyKeydown(event: KeyboardEvent) {
  if (!showFamilyDropdown.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      showFamilyDropdown.value = true
      founderFamilyHighlightIndex.value = 0
      event.preventDefault()
    }
    return
  }

  const families = filteredFamilies.value
  // Items: families + "No family" option + "Create new" (if search has text)
  const hasCreateNew = familySearch.value.trim().length > 0
  const totalItems = families.length + 1 + (hasCreateNew ? 1 : 0) // +1 for "No family"

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      founderFamilyHighlightIndex.value = (founderFamilyHighlightIndex.value + 1) % totalItems
      break
    case 'ArrowUp':
      event.preventDefault()
      founderFamilyHighlightIndex.value = founderFamilyHighlightIndex.value <= 0
        ? totalItems - 1
        : founderFamilyHighlightIndex.value - 1
      break
    case 'Enter':
      event.preventDefault()
      if (founderFamilyHighlightIndex.value >= 0) {
        if (founderFamilyHighlightIndex.value < families.length) {
          // Select a family
          selectFounderFamily(families[founderFamilyHighlightIndex.value])
        } else if (founderFamilyHighlightIndex.value === families.length) {
          // "No family" option
          selectFounderNoFamily()
        } else if (hasCreateNew) {
          // "Create new" option
          createFounderFamily()
        }
        founderFamilyHighlightIndex.value = -1
      }
      break
    case 'Escape':
      event.preventDefault()
      showFamilyDropdown.value = false
      founderFamilyHighlightIndex.value = -1
      break
  }
}

// Editing family handlers (for existing persons)
const filteredEditingFamilies = computed(() => {
  const search = editingFamilySearch.value.trim().toLowerCase()
  if (!search) return familiesWithFounders.value
  return familiesWithFounders.value.filter(({ family }) =>
    family.name.toLowerCase().includes(search) ||
    family.birthPlace?.toLowerCase().includes(search)
  )
})

// Get current family info for editing
const currentEditingFamily = computed(() => {
  if (!editingFamilyId.value) return null
  return familiesWithFounders.value.find(f => f.family.id === editingFamilyId.value) || null
})

function selectEditingFamily(familyData: { family: Family; founder: Person | null }) {
  if (!pendingNode.value?.existingPersonId) return

  // Update the pending node's formData so it gets saved with "Save Changes"
  updatePendingNode({ familyId: familyData.family.id })

  editingFamilyId.value = familyData.family.id
  editingFamilySearch.value = familyData.family.name
  showEditingFamilyDropdown.value = false
}

function selectNoFamily() {
  if (!pendingNode.value?.existingPersonId) return

  // Set familyId to undefined - person has no known family
  // They'll still appear in the tree via relationships
  updatePendingNode({ familyId: undefined })

  editingFamilyId.value = undefined
  editingFamilySearch.value = ''
  showEditingFamilyDropdown.value = false
}

function clearEditingFamily() {
  if (!pendingNode.value?.existingPersonId) return

  // Update the pending node's formData so it gets saved with "Save Changes"
  updatePendingNode({ familyId: undefined })

  editingFamilyId.value = undefined
  editingFamilySearch.value = ''
}

async function createEditingFamily() {
  if (!editingFamilySearch.value.trim() || !pendingNode.value?.existingPersonId) return

  isUpdatingFamily.value = true
  try {
    const newFamilyName = editingFamilySearch.value.trim().toUpperCase()
    const newFamilyId = await familyRepository.create({
      name: newFamilyName,
    })

    // Refresh families list
    familiesWithFounders.value = await familyRepository.getAllWithFounders()

    // Update the pending node's formData so it gets saved with "Save Changes"
    updatePendingNode({ familyId: newFamilyId })

    editingFamilyId.value = newFamilyId
    editingFamilySearch.value = newFamilyName
    showEditingFamilyDropdown.value = false
  } catch (error) {
    console.error('Failed to create family:', error)
    alert('Failed to create family.')
  } finally {
    isUpdatingFamily.value = false
  }
}

function openEditingFamilyDropdown() {
  showEditingFamilyDropdown.value = true
  editingFamilyHighlightIndex.value = 0
}

function hideEditingFamilyDropdown() {
  setTimeout(() => {
    showEditingFamilyDropdown.value = false
    editingFamilyHighlightIndex.value = -1
  }, 200)
}

// Keyboard navigation for editing family dropdown
function handleEditingFamilyKeydown(event: KeyboardEvent) {
  if (!showEditingFamilyDropdown.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      showEditingFamilyDropdown.value = true
      editingFamilyHighlightIndex.value = 0
      event.preventDefault()
    }
    return
  }

  const families = filteredEditingFamilies.value
  // Items: families + "No family" option + "Create new" (if search has text)
  const hasCreateNew = editingFamilySearch.value.trim().length > 0
  const totalItems = families.length + 1 + (hasCreateNew ? 1 : 0) // +1 for "No family"

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      editingFamilyHighlightIndex.value = (editingFamilyHighlightIndex.value + 1) % totalItems
      break
    case 'ArrowUp':
      event.preventDefault()
      editingFamilyHighlightIndex.value = editingFamilyHighlightIndex.value <= 0
        ? totalItems - 1
        : editingFamilyHighlightIndex.value - 1
      break
    case 'Enter':
      event.preventDefault()
      if (editingFamilyHighlightIndex.value >= 0) {
        if (editingFamilyHighlightIndex.value < families.length) {
          // Select a family
          selectEditingFamily(families[editingFamilyHighlightIndex.value])
        } else if (editingFamilyHighlightIndex.value === families.length) {
          // "No family" option
          selectNoFamily()
        } else if (hasCreateNew) {
          // "Create new" option
          createEditingFamily()
        }
        editingFamilyHighlightIndex.value = -1
      }
      break
    case 'Escape':
      event.preventDefault()
      showEditingFamilyDropdown.value = false
      editingFamilyHighlightIndex.value = -1
      break
  }
}

// Duplicate detection state
const allPersonsCache = ref<Person[]>([])
const potentialMatches = ref<Person[]>([])
const selectedExistingPerson = ref<Person | null>(null)
const isLinkingMode = ref(false)

// Search for potential duplicates based on name
function searchPotentialMatches(firstName: string, lastName: string) {
  if (!firstName.trim() || !lastName.trim()) {
    potentialMatches.value = []
    return
  }

  const firstNameLower = firstName.trim().toLowerCase()
  const lastNameLower = lastName.trim().toLowerCase()

  // Find matches: exact match on first name (or nickname) AND last name
  const matches = allPersonsCache.value.filter(person => {
    if (!person.id) return false
    // Don't match the person being edited
    if (pendingNode.value?.existingPersonId === person.id) return false

    const personFirstName = (person.firstName || '').toLowerCase()
    const personNickname = (person.nickname || '').toLowerCase()
    const personLastName = (person.lastName || '').toLowerCase()

    // Match first name or nickname
    const firstNameMatch = personFirstName === firstNameLower || personNickname === firstNameLower
    // Match last name
    const lastNameMatch = personLastName === lastNameLower

    return firstNameMatch && lastNameMatch
  })

  potentialMatches.value = matches
}

// Select an existing person to link to
function selectExistingPerson(person: Person) {
  selectedExistingPerson.value = person
  isLinkingMode.value = true
}

// Cancel linking and go back to creating new
function cancelLinking() {
  selectedExistingPerson.value = null
  isLinkingMode.value = false
}

// Get birth year from birth date
function getBirthYear(birthDate: string | undefined): string | null {
  if (!birthDate) return null
  const match = birthDate.match(/^\d{4}/)
  return match ? match[0] : null
}

// Get profile picture URL for a person
function getProfilePictureUrl(personId: number | undefined): string | null {
  if (!personId) return null
  return profilePictures.value.get(personId) || null
}

// Get expected family based on pending connections (for family mismatch detection)
function getExpectedFamilyFromConnections(): { familyId: number; familyName: string; reason: string } | null {
  // Check for parent connections where the parent is male (father determines family)
  const fatherConnection = pendingConnections.value.find(conn => {
    if (conn.type !== 'parent') return false
    const parent = allPersonsCache.value.find(p => p.id === conn.targetPersonId)
    return parent?.gender === 'male'
  })

  if (fatherConnection) {
    const father = allPersonsCache.value.find(p => p.id === fatherConnection.targetPersonId)
    if (father?.familyId) {
      const family = familiesWithFounders.value.find(f => f.family.id === father.familyId)
      return {
        familyId: father.familyId,
        familyName: family?.family.name || 'Unknown',
        reason: `as child of ${father.firstName} ${father.lastName}`
      }
    }
  }

  return null
}

// Check if the selected person has a family mismatch with the expected family
const familyMismatchInfo = computed(() => {
  if (!isLinkingMode.value || !selectedExistingPerson.value) return null

  const expected = getExpectedFamilyFromConnections()
  if (!expected) return null

  const currentFamilyId = selectedExistingPerson.value.familyId
  if (currentFamilyId === expected.familyId) return null

  // There's a mismatch
  const currentFamily = currentFamilyId
    ? familiesWithFounders.value.find(f => f.family.id === currentFamilyId)?.family.name || 'Unknown'
    : 'None'

  return {
    currentFamilyId,
    currentFamilyName: currentFamily,
    expectedFamilyId: expected.familyId,
    expectedFamilyName: expected.familyName,
    reason: expected.reason
  }
})

// Load all persons for duplicate checking
async function loadAllPersons() {
  allPersonsCache.value = await personRepository.getAll()
}

// Load families on mount
onMounted(async () => {
  familiesWithFounders.value = await familyRepository.getAllWithFounders()
})

// Load all persons and families when form becomes active (for family member search and duplicate detection)
watch(
  () => pendingNode.value,
  async (newNode) => {
    if (newNode) {
      // Always load persons cache and families when form opens
      // This ensures newly created families are available
      await loadAllPersons()
      familiesWithFounders.value = await familyRepository.getAllWithFounders()
    }
  },
  { immediate: true }
)

// Note: Family is now derived from father connection, not manually selected

// Form title
const formTitle = computed(() => {
  if (!pendingNode.value) return ''
  return isEditingExisting.value ? 'Edit Person' : 'New Person'
})

// Sync local form with pending node
const form = computed(() => pendingNode.value?.formData)

// Check if we're creating a parent of an existing person
// (pendingConnections has a 'child' connection = new person is parent of existing person)
const isCreatingParent = computed(() => {
  return pendingConnections.value.some(conn => conn.type === 'child')
})

// Get the child's lastName when creating a parent (for auto-fill logic)
const childLastName = computed(() => {
  if (!isCreatingParent.value) return null
  const childConnection = pendingConnections.value.find(conn => conn.type === 'child')
  if (!childConnection) return null
  const child = allPersonsCache.value.find(p => p.id === childConnection.targetPersonId)
  return child?.lastName || null
})

// Watch for gender changes when creating a parent
// - For fathers (male): keep the child's lastName (patrilineal inheritance)
// - For mothers (female): clear lastName so user must enter maiden name
watch(
  () => pendingNode.value?.formData?.gender,
  (newGender, oldGender) => {
    // Only react when creating a parent and gender actually changed
    if (!isCreatingParent.value || !newGender || newGender === oldGender) return
    if (isEditingExisting.value) return  // Don't change for existing persons

    if (newGender === 'female') {
      // Mother: clear lastName if it's the same as child's lastName
      // User must enter her maiden name
      if (form.value?.lastName === childLastName.value) {
        updatePendingNode({ lastName: '' })
      }
    } else if (newGender === 'male' && childLastName.value) {
      // Father: set lastName to child's lastName if currently empty
      if (!form.value?.lastName) {
        updatePendingNode({ lastName: childLastName.value })
      }
    }
  }
)

// Watch for name changes to search for duplicates (live search)
watch(
  () => ({
    firstName: pendingNode.value?.formData?.firstName,
    lastName: pendingNode.value?.formData?.lastName
  }),
  (newVal) => {
    const { firstName, lastName } = newVal
    if (!isEditingExisting.value && firstName && lastName) {
      searchPotentialMatches(firstName, lastName)
    } else {
      potentialMatches.value = []
    }
    // Reset linking mode when name changes
    if (isLinkingMode.value) {
      cancelLinking()
    }
  },
  { deep: true }
)

// Update form field
function updateField<K extends keyof NonNullable<typeof form.value>>(
  field: K,
  value: NonNullable<typeof form.value>[K]
) {
  updatePendingNode({ [field]: value })
}


// Date helpers
function toggleBirthDateUnknown() {
  if (!form.value) return
  updatePendingNode({
    birthDateUnknown: !form.value.birthDateUnknown,
    birthDate: !form.value.birthDateUnknown ? '' : form.value.birthDate
  })
}

function toggleDeathDateUnknown() {
  if (!form.value) return
  updatePendingNode({
    deathDateUnknown: !form.value.deathDateUnknown,
    deathDate: !form.value.deathDateUnknown ? '' : form.value.deathDate
  })
}

// Location search
function searchLocation(query: string) {
  if (locationSearchTimeout) {
    clearTimeout(locationSearchTimeout)
  }

  updatePendingNode({ residenceLat: undefined, residenceLng: undefined })

  if (!query || query.trim().length < 2) {
    locationSuggestions.value = []
    showLocationSuggestions.value = false
    return
  }

  locationSearchTimeout = setTimeout(async () => {
    isSearchingLocation.value = true
    try {
      const results = await geocodingService.search(query, 5)
      locationSuggestions.value = results
      showLocationSuggestions.value = results.length > 0
    } catch (error) {
      console.error('Location search error:', error)
      locationSuggestions.value = []
    } finally {
      isSearchingLocation.value = false
    }
  }, 500)
}

function selectLocation(location: GeocodedLocation) {
  updatePendingNode({
    residenceLocation: location.displayName,
    residenceLat: location.lat,
    residenceLng: location.lng
  })
  showLocationSuggestions.value = false
  locationSuggestions.value = []
}

// Handle save
async function handleSave() {
  try {
    let personId: number | null = null

    if (isLinkingMode.value && selectedExistingPerson.value?.id) {
      // Check for family mismatch and prompt user
      let updateFamilyId: number | undefined = undefined

      if (familyMismatchInfo.value) {
        const mismatch = familyMismatchInfo.value
        const confirmed = confirm(
          `Family mismatch detected!\n\n` +
          `${getDisplayName(selectedExistingPerson.value)} is currently in the "${mismatch.currentFamilyName}" family, ` +
          `but ${mismatch.reason} they should be in the "${mismatch.expectedFamilyName}" family.\n\n` +
          `Do you want to update their family to "${mismatch.expectedFamilyName}"?`
        )

        if (confirmed) {
          updateFamilyId = mismatch.expectedFamilyId
        }
      }

      // Link to existing person instead of creating new
      personId = await linkToExistingPerson(selectedExistingPerson.value.id, updateFamilyId)
      // Refresh all persons cache after linking
      await loadAllPersons()
    } else {
      // Create new person - pass founderFamilyId if this is a founder
      personId = await savePendingNode(selectedFounderFamilyId.value)
      // Refresh all persons cache after creating
      await loadAllPersons()
    }

    if (personId) {
      emit('saved', personId)
    }
  } catch (error) {
    console.error('Failed to save:', error)
    alert('Failed to save. Please try again.')
  }
}

// Handle cancel
function handleCancel() {
  cancelPendingNode()
  emit('cancelled')
}

// Hide location dropdown with delay
function hideLocationDropdown() {
  setTimeout(() => {
    showLocationSuggestions.value = false
  }, 200)
}

// Connection type helpers
function getConnectionColor(type: string): string {
  switch (type) {
    case 'parent': return 'bg-blue-500'
    case 'child': return 'bg-green-500'
    case 'spouse': return 'bg-pink-500'
    default: return 'bg-gray-500'
  }
}

function getConnectionTypeLabel(type: string): string {
  switch (type) {
    case 'parent': return 'Parent'
    case 'child': return 'Child'
    case 'spouse': return 'Spouse'
    default: return type
  }
}

// Connection picker state (for adding connections from within the form)
const showConnectionPicker = ref(false)
const connectionTypeToAdd = ref<'parent' | 'child' | 'spouse'>('spouse')
const connectionSearchQuery = ref('')

// Filter available persons for connection picker
const availablePersonsForConnection = computed(() => {
  const existingTargetIds = new Set(pendingConnections.value.map(c => c.targetPersonId))
  const query = connectionSearchQuery.value.toLowerCase().trim()

  return familyPersons.value
    .filter(p => {
      if (!p.id) return false
      if (existingTargetIds.has(p.id)) return false
      if (!query) return true
      const fullName = `${p.firstName} ${p.lastName}`.toLowerCase()
      return fullName.includes(query)
    })
    .slice(0, 10) // Limit to 10 results
})

function openConnectionPicker(type: 'parent' | 'child' | 'spouse') {
  connectionTypeToAdd.value = type
  connectionSearchQuery.value = ''
  showConnectionPicker.value = true
}

function selectPersonForConnection(personId: number) {
  addConnectionDirect(connectionTypeToAdd.value, personId)
  showConnectionPicker.value = false
  connectionSearchQuery.value = ''
}

// === Relationships functions (for editing existing persons) ===

// Load relationships for the person being edited
async function loadExistingRelationships(personId: number) {
  isLoadingRelationships.value = true
  try {
    existingRelationships.value = await relationshipRepository.getByPersonId(personId)
  } catch (error) {
    console.error('Failed to load relationships:', error)
    existingRelationships.value = []
  } finally {
    isLoadingRelationships.value = false
  }
}

// Get relationship label from the perspective of the person being edited
function getRelationshipLabel(rel: Relationship): string {
  if (!pendingNode.value?.existingPersonId) return rel.type
  const type = relationshipRepository.getRelationshipLabel(rel, pendingNode.value.existingPersonId)
  return relationshipLabels[type] || type
}

// Sort relationships alphabetically by label
const sortedRelationships = computed(() => {
  return [...existingRelationships.value].sort((a, b) => {
    return getRelationshipLabel(a).localeCompare(getRelationshipLabel(b))
  })
})

// Get the related person from a relationship
function getRelatedPerson(rel: Relationship): Person | undefined {
  if (!pendingNode.value?.existingPersonId) return undefined
  const otherId = relationshipRepository.getOtherPersonId(rel, pendingNode.value.existingPersonId)
  return familyPersons.value.find(p => p.id === otherId)
}

// Navigate to a related person
function navigateToRelated(personId: number) {
  emit('navigate-to-person', personId)
}

// Delete a relationship
async function deleteRelationship(relationshipId: number) {
  if (!confirm('Remove this relationship?')) return
  try {
    await relationshipRepository.delete(relationshipId)
    // Reload relationships
    if (pendingNode.value?.existingPersonId) {
      await loadExistingRelationships(pendingNode.value.existingPersonId)
    }
    // Refresh tree to reflect changes
    await refresh()
  } catch (error) {
    console.error('Failed to delete relationship:', error)
    alert('Failed to remove relationship.')
  }
}

// Delete the person being edited
async function deletePerson() {
  if (!pendingNode.value?.existingPersonId) return

  const personId = pendingNode.value.existingPersonId
  const person = allPersonsCache.value.find(p => p.id === personId)
  const name = person ? getDisplayName(person) : 'this person'

  if (!confirm(`Delete ${name}? This will also remove all their tags and relationships.`)) return

  isDeletingPerson.value = true
  try {
    await personRepository.delete(personId)
    await refresh()
    cancelPendingNode()
    emit('deleted', personId)
  } catch (error) {
    console.error('Failed to delete person:', error)
    alert('Failed to delete person.')
  } finally {
    isDeletingPerson.value = false
  }
}

// === Profile Picture functions (for editing existing persons) ===

// Load tags for the person being edited (for profile picture selection)
async function loadPersonTags(personId: number) {
  isLoadingTags.value = true
  try {
    const tags = await tagRepository.getByPersonId(personId)

    // Create blob URLs for cropped faces
    const tagsWithUrls = tags.map(tag => ({
      ...tag,
      photoUrl: tag.croppedFaceBlob ? URL.createObjectURL(tag.croppedFaceBlob) : undefined
    }))

    personTags.value = tagsWithUrls

    // Load current profile picture
    const person = allPersonsCache.value.find(p => p.id === personId)
    if (person?.profilePictureTagId) {
      currentProfileTagId.value = person.profilePictureTagId
      const profileTag = tags.find(t => t.id === person.profilePictureTagId)
      if (profileTag?.croppedFaceBlob) {
        currentProfilePicUrl.value = URL.createObjectURL(profileTag.croppedFaceBlob)
      }
    } else {
      currentProfileTagId.value = null
      currentProfilePicUrl.value = null
    }
  } catch (error) {
    console.error('Failed to load tags:', error)
    personTags.value = []
  } finally {
    isLoadingTags.value = false
  }
}

// Set a tag as the profile picture
async function setProfilePicture(tagId: number) {
  if (!pendingNode.value?.existingPersonId) return

  try {
    await personRepository.update(pendingNode.value.existingPersonId, {
      profilePictureTagId: tagId
    })

    // Update local state
    currentProfileTagId.value = tagId
    const tag = personTags.value.find(t => t.id === tagId)
    if (tag?.photoUrl) {
      if (currentProfilePicUrl.value) {
        URL.revokeObjectURL(currentProfilePicUrl.value)
      }
      currentProfilePicUrl.value = tag.photoUrl
    }

    // Refresh the tree to update profile pictures
    await refresh()
  } catch (error) {
    console.error('Failed to set profile picture:', error)
    alert('Failed to set profile picture.')
  }
}

// Remove current profile picture
async function removeProfilePicture() {
  if (!pendingNode.value?.existingPersonId) return

  try {
    await personRepository.update(pendingNode.value.existingPersonId, {
      profilePictureTagId: undefined
    })

    currentProfileTagId.value = null
    if (currentProfilePicUrl.value) {
      URL.revokeObjectURL(currentProfilePicUrl.value)
      currentProfilePicUrl.value = null
    }

    await refresh()
  } catch (error) {
    console.error('Failed to remove profile picture:', error)
  }
}

// Handle photo file selection
function handlePhotoFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  // Validate it's an image
  if (!file.type.startsWith('image/')) {
    alert('Please select an image file.')
    return
  }

  newPhotoFile.value = file

  // Create preview
  if (newPhotoPreview.value) {
    URL.revokeObjectURL(newPhotoPreview.value)
  }
  newPhotoPreview.value = URL.createObjectURL(file)
}

// Clear the photo preview without closing the upload dialog
function clearPhotoPreview() {
  newPhotoFile.value = null
  if (newPhotoPreview.value) {
    URL.revokeObjectURL(newPhotoPreview.value)
    newPhotoPreview.value = null
  }
}

// Cancel photo upload
function cancelPhotoUpload() {
  showUploadPhoto.value = false
  clearPhotoPreview()
  newPhotoDate.value = ''
  newPhotoLocation.value = ''
  newPhotoDescription.value = ''
}

// Close profile picture picker
function closeProfilePicturePicker() {
  showProfilePicturePicker.value = false
  cancelPhotoUpload()
}

// Upload new photo and set as profile picture
async function uploadAndSetProfilePicture() {
  if (!pendingNode.value?.existingPersonId || !newPhotoFile.value) return

  uploadingPhoto.value = true

  try {
    const file = newPhotoFile.value

    // Read file as blob
    const imageBlob = new Blob([await file.arrayBuffer()], { type: file.type })

    // Get image dimensions
    const img = new Image()
    const dimensionsPromise = new Promise<{ width: number; height: number }>((resolve) => {
      img.onload = () => resolve({ width: img.width, height: img.height })
      img.src = URL.createObjectURL(imageBlob)
    })
    const { width, height } = await dimensionsPromise
    URL.revokeObjectURL(img.src)

    // Create thumbnail (max 300px)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    const maxThumb = 300
    const thumbScale = Math.min(maxThumb / width, maxThumb / height, 1)
    canvas.width = width * thumbScale
    canvas.height = height * thumbScale
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const thumbnailBlob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.8)
    })

    // Create the photo
    const photoId = await photoRepository.create({
      imageBlob,
      thumbnailBlob,
      originalFilename: file.name,
      dateTaken: newPhotoDate.value || undefined,
      location: newPhotoLocation.value || undefined,
      description: newPhotoDescription.value || undefined,
      width,
      height
    })

    // Create a tag covering the whole photo (portrait photo)
    const tagId = await tagRepository.create({
      personId: pendingNode.value.existingPersonId,
      photoId,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      croppedFaceBlob: thumbnailBlob // Use thumbnail as cropped face for portraits
    })

    // Set as profile picture
    await personRepository.update(pendingNode.value.existingPersonId, {
      profilePictureTagId: tagId
    })

    // Refresh data
    await loadPersonTags(pendingNode.value.existingPersonId)
    await refresh()

    // Close picker
    closeProfilePicturePicker()
  } catch (error) {
    console.error('Failed to upload photo:', error)
    alert('Failed to upload photo.')
  } finally {
    uploadingPhoto.value = false
  }
}

// Reset highlight index when search text changes
watch(familySearch, () => {
  founderFamilyHighlightIndex.value = 0
})

watch(editingFamilySearch, () => {
  editingFamilyHighlightIndex.value = 0
})

// Reset sections when a new node is selected
watch(() => pendingNode.value?.tempId, async () => {
  // Reset progressive form state for new persons
  currentSection.value = 'basic'
  completedSections.value = new Set()

  // Reset expandable sections for editing existing persons
  expandedSections.value = {
    basic: true,
    dates: false,
    places: false,
    family: true,
    connections: true,
    relationships: true
  }

  // Reset duplicate detection state
  potentialMatches.value = []
  selectedExistingPerson.value = null
  isLinkingMode.value = false

  // Auto-select current family for founders in new family mode or empty families
  if (!isEditingExisting.value && currentFamilyId.value) {
    selectedFounderFamilyId.value = currentFamilyId.value
    familySearch.value = currentFamilyName.value || ''
  } else {
    selectedFounderFamilyId.value = undefined
    familySearch.value = ''
  }
  founderNoFamily.value = false

  // Reset relationships
  existingRelationships.value = []

  // Reset profile picture state
  personTags.value = []
  currentProfilePicUrl.value = null
  currentProfileTagId.value = null
  showProfilePicturePicker.value = false
  cancelPhotoUpload()

  // Load data if editing existing person
  if (isEditingExisting.value && pendingNode.value?.existingPersonId) {
    loadExistingRelationships(pendingNode.value.existingPersonId)
    loadPersonTags(pendingNode.value.existingPersonId)
    // Load current family for editing - use formData.familyId which is already set by startEditingPerson
    // Ensure families are loaded first (may have been created just before editing)
    familiesWithFounders.value = await familyRepository.getAllWithFounders()
    const familyId = pendingNode.value.formData.familyId
    if (familyId) {
      editingFamilyId.value = familyId
      const family = familiesWithFounders.value.find(f => f.family.id === familyId)
      editingFamilySearch.value = family?.family.name || ''
    } else {
      editingFamilyId.value = undefined
      editingFamilySearch.value = ''
    }
  }
})
</script>

<template>
  <Transition name="slide-in">
    <div
      v-if="pendingNode && form"
      class="fixed right-4 top-4 bottom-4 w-[540px] bg-theme-secondary border border-theme rounded-2xl shadow-2xl z-[1200] flex flex-col overflow-hidden"
    >
      <!-- Header -->
      <div class="px-4 py-3 border-b border-theme flex items-center gap-3 shrink-0">
        <!-- Profile picture (only for editing existing persons) -->
        <button
          v-if="isEditingExisting"
          @click="showProfilePicturePicker = true"
          class="w-12 h-12 rounded-full overflow-hidden bg-theme-tertiary flex-shrink-0 border-2 border-theme hover:border-[var(--accent-bg)] transition-colors relative group"
          title="Change profile picture"
        >
          <img
            v-if="currentProfilePicUrl"
            :src="currentProfilePicUrl"
            class="w-full h-full object-cover"
            alt="Profile picture"
          />
          <div v-else class="w-full h-full flex items-center justify-center text-theme-muted text-lg">
            {{ form?.firstName?.charAt(0) || '?' }}
          </div>
          <!-- Hover overlay -->
          <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <svg class="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
        </button>
        <h3 class="text-lg font-semibold text-theme-primary flex-1">{{ formTitle }}</h3>
        <button
          @click="handleCancel"
          class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
          title="Cancel"
        >
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Scrollable content -->
      <div class="flex-1 overflow-y-auto">
        <!-- Basic Info Section -->
        <div class="border-b border-theme">
          <!-- Section Header -->
          <button
            @click="editSection('basic')"
            class="w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors"
            :class="{
              'hover:bg-theme-tertiary/50': !isSectionLocked('basic'),
              'opacity-50 cursor-not-allowed': isSectionLocked('basic'),
              'bg-theme-tertiary/30': isSectionActive('basic') && !isEditingExisting
            }"
            :disabled="isSectionLocked('basic')"
          >
            <!-- Completion indicator -->
            <div
              v-if="!isEditingExisting"
              class="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-medium"
              :class="{
                'bg-green-500 text-white': isSectionCompleted('basic'),
                'bg-[var(--accent-bg)] text-white': isSectionActive('basic') && !isSectionCompleted('basic'),
                'bg-theme-tertiary text-theme-muted': isSectionLocked('basic')
              }"
            >
              <svg v-if="isSectionCompleted('basic')" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
              <span v-else>1</span>
            </div>
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-theme-primary">{{ getSectionLabel('basic') }}</span>
              <!-- Summary when collapsed -->
              <div
                v-if="!isEditingExisting && isSectionCompleted('basic') && !isSectionActive('basic')"
                class="text-xs text-theme-muted truncate mt-0.5"
              >
                {{ getSectionSummary('basic') }}
              </div>
            </div>
            <svg
              v-if="isEditingExisting"
              class="w-4 h-4 text-theme-muted transition-transform"
              :class="{ 'rotate-180': expandedSections.basic }"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <!-- Section Content -->
          <div v-show="isSectionActive('basic')" class="px-4 pb-3 space-y-2.5">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs text-theme-muted mb-1">First Name <span class="text-red-400">*</span></label>
                <input
                  :value="form.firstName"
                  @input="updateField('firstName', ($event.target as HTMLInputElement).value)"
                  type="text"
                  class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                />
              </div>
              <div>
                <label class="block text-xs text-theme-muted mb-1">Last Name <span class="text-red-400">*</span></label>
                <input
                  :value="form.lastName"
                  @input="updateField('lastName', ($event.target as HTMLInputElement).value)"
                  type="text"
                  class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label class="block text-xs text-theme-muted mb-1">Nickname</label>
              <input
                :value="form.nickname"
                @input="updateField('nickname', ($event.target as HTMLInputElement).value)"
                type="text"
                placeholder="Optional"
                class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                       placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
              />
            </div>

            <div>
              <label class="block text-xs text-theme-muted mb-1">Gender <span class="text-red-400">*</span></label>
              <div class="flex gap-4">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    :checked="form.gender === 'male'"
                    @change="updateField('gender', 'male')"
                    class="w-3.5 h-3.5 text-[var(--accent-bg)]"
                  />
                  <span class="text-sm text-theme-primary">Male</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    :checked="form.gender === 'female'"
                    @change="updateField('gender', 'female')"
                    class="w-3.5 h-3.5 text-[var(--accent-bg)]"
                  />
                  <span class="text-sm text-theme-primary">Female</span>
                </label>
              </div>
            </div>

            <!-- Potential Matches / Linking Mode Panel -->
            <div v-if="!isEditingExisting && (potentialMatches.length > 0 || isLinkingMode)" class="mt-2.5">
              <!-- Linking Mode: Show selected person -->
              <div v-if="isLinkingMode && selectedExistingPerson" class="p-2.5 bg-green-500/20 border border-green-500/40 rounded-lg">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-medium text-green-400">Linking to existing person</span>
                  <button
                    @click="cancelLinking"
                    class="text-xs text-green-400 hover:text-green-300 underline"
                  >
                    Cancel
                  </button>
                </div>
                <div class="flex items-center gap-3">
                  <!-- Profile picture -->
                  <div class="w-12 h-12 rounded-full overflow-hidden bg-theme-tertiary flex-shrink-0">
                    <img
                      v-if="getProfilePictureUrl(selectedExistingPerson.id)"
                      :src="getProfilePictureUrl(selectedExistingPerson.id)!"
                      class="w-full h-full object-cover"
                      alt=""
                    />
                    <div v-else class="w-full h-full flex items-center justify-center text-theme-muted text-lg">
                      {{ selectedExistingPerson.firstName?.charAt(0) || '?' }}
                    </div>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-sm text-theme-primary font-medium">
                      {{ getDisplayName(selectedExistingPerson) }}
                    </div>
                    <div class="text-xs text-theme-muted mt-0.5">
                      <span v-if="selectedExistingPerson?.familyId">
                        {{ familiesWithFounders.find(f => f.family.id === selectedExistingPerson?.familyId)?.family.name || 'Unknown' }} family
                      </span>
                      <span v-if="getBirthYear(selectedExistingPerson?.birthDate)"> · Born {{ getBirthYear(selectedExistingPerson?.birthDate) }}</span>
                    </div>
                  </div>
                </div>
                <!-- Family mismatch warning -->
                <div v-if="familyMismatchInfo" class="mt-2 p-2 bg-amber-500/20 border border-amber-500/40 rounded-lg text-xs">
                  <span class="text-amber-400 font-medium">Family mismatch:</span>
                  <span class="text-theme-muted">
                    Currently in "{{ familyMismatchInfo.currentFamilyName }}" but {{ familyMismatchInfo.reason }} should be in "{{ familyMismatchInfo.expectedFamilyName }}".
                    You'll be prompted to update when saving.
                  </span>
                </div>
                <div class="text-xs text-green-400 mt-2">
                  Add connections using the hotspots, then save to link this person to the tree.
                </div>
              </div>

              <!-- Match List: Show potential matches -->
              <div v-else-if="potentialMatches.length > 0" class="p-2.5 bg-amber-500/20 border border-amber-500/40 rounded-lg">
                <div class="text-xs font-medium text-amber-400 mb-2">
                  Potential match{{ potentialMatches.length > 1 ? 'es' : '' }} found
                </div>
                <div class="space-y-1.5 max-h-48 overflow-y-auto">
                  <div
                    v-for="match in potentialMatches"
                    :key="match.id"
                    class="flex items-center gap-3 p-2 bg-theme-tertiary rounded-lg hover:bg-theme-secondary transition-colors"
                  >
                    <!-- Profile picture -->
                    <div class="w-10 h-10 rounded-full overflow-hidden bg-theme-secondary flex-shrink-0">
                      <img
                        v-if="getProfilePictureUrl(match.id)"
                        :src="getProfilePictureUrl(match.id)!"
                        class="w-full h-full object-cover"
                        alt=""
                      />
                      <div v-else class="w-full h-full flex items-center justify-center text-theme-muted">
                        {{ match.firstName?.charAt(0) || '?' }}
                      </div>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="text-sm text-theme-primary font-medium truncate">
                        {{ getDisplayName(match) }}
                      </div>
                      <div class="text-xs text-theme-muted truncate">
                        <span v-if="match.familyId">
                          {{ familiesWithFounders.find(f => f.family.id === match.familyId)?.family.name || 'Unknown' }} family
                        </span>
                        <span v-if="getBirthYear(match.birthDate)"> · Born {{ getBirthYear(match.birthDate) }}</span>
                        <span v-else-if="!match.familyId" class="italic">No family assigned</span>
                      </div>
                    </div>
                    <button
                      @click="selectExistingPerson(match)"
                      class="px-2 py-1 text-xs bg-amber-500/30 text-amber-400 hover:bg-amber-500/50 rounded-md transition-colors shrink-0"
                    >
                      Link
                    </button>
                  </div>
                </div>
                <div class="text-xs text-theme-muted mt-2">
                  Click "Link" to use an existing person, or continue to create a new one.
                </div>
              </div>
            </div>

            <!-- Continue button for new person flow -->
            <button
              v-if="!isEditingExisting && !isLinkingMode"
              @click="advanceSection"
              :disabled="!canCompleteSection('basic')"
              class="w-full mt-3 py-2 text-sm font-medium rounded-lg transition-colors"
              :class="canCompleteSection('basic')
                ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90'
                : 'bg-theme-tertiary text-theme-muted cursor-not-allowed'"
            >
              Continue
            </button>
          </div>
        </div>

        <!-- Dates Section -->
        <div class="border-b border-theme">
          <button
            @click="editSection('dates')"
            class="w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors"
            :class="{
              'hover:bg-theme-tertiary/50': !isSectionLocked('dates'),
              'opacity-50 cursor-not-allowed': isSectionLocked('dates'),
              'bg-theme-tertiary/30': isSectionActive('dates') && !isEditingExisting
            }"
            :disabled="isSectionLocked('dates')"
          >
            <!-- Completion indicator -->
            <div
              v-if="!isEditingExisting"
              class="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-medium"
              :class="{
                'bg-green-500 text-white': isSectionCompleted('dates'),
                'bg-[var(--accent-bg)] text-white': isSectionActive('dates') && !isSectionCompleted('dates'),
                'bg-theme-tertiary text-theme-muted': isSectionLocked('dates')
              }"
            >
              <svg v-if="isSectionCompleted('dates')" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
              <span v-else>2</span>
            </div>
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-theme-primary">{{ getSectionLabel('dates') }}</span>
              <div
                v-if="!isEditingExisting && isSectionCompleted('dates') && !isSectionActive('dates')"
                class="text-xs text-theme-muted truncate mt-0.5"
              >
                {{ getSectionSummary('dates') }}
              </div>
            </div>
            <svg
              v-if="isEditingExisting"
              class="w-4 h-4 text-theme-muted transition-transform"
              :class="{ 'rotate-180': expandedSections.dates }"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div v-show="isSectionActive('dates')" class="px-4 pb-3 space-y-2.5">
            <div>
              <label class="block text-xs text-theme-muted mb-1">Birth Date</label>
              <div class="flex items-center gap-2">
                <input
                  :value="form.birthDate"
                  @input="updateField('birthDate', ($event.target as HTMLInputElement).value)"
                  type="date"
                  :disabled="form.birthDateUnknown"
                  :class="form.birthDateUnknown ? 'opacity-50' : ''"
                  class="flex-1 px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                />
                <button
                  @click="toggleBirthDateUnknown"
                  :class="form.birthDateUnknown ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'border border-theme text-theme-muted hover:text-theme-primary'"
                  class="px-2 py-1.5 text-xs transition-colors rounded-lg"
                  title="Mark as unknown"
                >?</button>
              </div>
            </div>

            <div>
              <label class="block text-xs text-theme-muted mb-1">Death Date</label>
              <div class="flex items-center gap-2">
                <input
                  :value="form.deathDate"
                  @input="updateField('deathDate', ($event.target as HTMLInputElement).value)"
                  type="date"
                  :disabled="form.deathDateUnknown"
                  :class="form.deathDateUnknown ? 'opacity-50' : ''"
                  class="flex-1 px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                />
                <button
                  @click="toggleDeathDateUnknown"
                  :class="form.deathDateUnknown ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'border border-theme text-theme-muted hover:text-theme-primary'"
                  class="px-2 py-1.5 text-xs transition-colors rounded-lg"
                  title="Mark as unknown"
                >?</button>
              </div>
            </div>

            <!-- Continue button -->
            <button
              v-if="!isEditingExisting"
              @click="advanceSection"
              class="w-full mt-3 py-2 text-sm font-medium rounded-lg bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-colors"
            >
              Continue
            </button>
          </div>
        </div>

        <!-- Places Section -->
        <div class="border-b border-theme">
          <button
            @click="editSection('places')"
            class="w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors"
            :class="{
              'hover:bg-theme-tertiary/50': !isSectionLocked('places'),
              'opacity-50 cursor-not-allowed': isSectionLocked('places'),
              'bg-theme-tertiary/30': isSectionActive('places') && !isEditingExisting
            }"
            :disabled="isSectionLocked('places')"
          >
            <!-- Completion indicator -->
            <div
              v-if="!isEditingExisting"
              class="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-medium"
              :class="{
                'bg-green-500 text-white': isSectionCompleted('places'),
                'bg-[var(--accent-bg)] text-white': isSectionActive('places') && !isSectionCompleted('places'),
                'bg-theme-tertiary text-theme-muted': isSectionLocked('places')
              }"
            >
              <svg v-if="isSectionCompleted('places')" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
              <span v-else>3</span>
            </div>
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-theme-primary">{{ getSectionLabel('places') }}</span>
              <div
                v-if="!isEditingExisting && isSectionCompleted('places') && !isSectionActive('places')"
                class="text-xs text-theme-muted truncate mt-0.5"
              >
                {{ getSectionSummary('places') }}
              </div>
            </div>
            <svg
              v-if="isEditingExisting"
              class="w-4 h-4 text-theme-muted transition-transform"
              :class="{ 'rotate-180': expandedSections.places }"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div v-show="isSectionActive('places')" class="px-4 pb-3 space-y-2.5">
            <div>
              <label class="block text-xs text-theme-muted mb-1">Birth Place</label>
              <input
                :value="form.birthPlace"
                @input="updateField('birthPlace', ($event.target as HTMLInputElement).value)"
                type="text"
                placeholder="e.g., Belgrade, Serbia"
                class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                       placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
              />
            </div>

            <div class="relative">
              <label class="block text-xs text-theme-muted mb-1">Current Residence</label>
              <div class="relative">
                <input
                  :value="form.residenceLocation"
                  @input="e => { updateField('residenceLocation', (e.target as HTMLInputElement).value); searchLocation((e.target as HTMLInputElement).value) }"
                  @focus="form.residenceLocation && form.residenceLocation.length >= 2 && searchLocation(form.residenceLocation)"
                  @blur="hideLocationDropdown"
                  type="text"
                  placeholder="Search location..."
                  class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent pr-8"
                />
                <div v-if="isSearchingLocation" class="absolute right-2.5 top-1/2 -translate-y-1/2">
                  <svg class="w-4 h-4 animate-spin text-theme-muted" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                  </svg>
                </div>
              </div>
              <div
                v-if="showLocationSuggestions && locationSuggestions.length > 0"
                class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme rounded-lg shadow-lg z-50 max-h-32 overflow-y-auto"
              >
                <div
                  v-for="(location, i) in locationSuggestions"
                  :key="i"
                  @mousedown.prevent="selectLocation(location)"
                  class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme last:border-b-0 first:rounded-t-lg last:rounded-b-lg"
                >
                  <div class="truncate">{{ location.displayName }}</div>
                </div>
              </div>
            </div>

            <div>
              <label class="block text-xs text-theme-muted mb-1">Biography</label>
              <!-- Bio Wizard button -->
              <button
                type="button"
                @click="showBioWizard = true"
                class="w-full mb-1.5 px-3 py-2 text-xs font-medium text-theme-muted border border-dashed border-theme rounded-lg
                       hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors flex items-center gap-2"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0">
                  <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                  <path d="M2 17l10 5 10-5"/>
                  <path d="M2 12l10 5 10-5"/>
                </svg>
                Bio Čarobnjak — napravi biografiju kroz pitanja
              </button>
              <textarea
                :value="form.bio"
                @input="updateField('bio', ($event.target as HTMLTextAreaElement).value)"
                rows="2"
                placeholder="Unesite biografiju ili koristite Bio Čarobnjak..."
                class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                       placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent resize-none"
              ></textarea>
            </div>

            <!-- Bio Wizard Modal -->
            <BioWizardModal
              :show="showBioWizard"
              :person="{
                firstName: form?.firstName || '',
                lastName: form?.lastName || '',
                gender: form?.gender || '',
                birthDate: form?.birthDate,
                deathDate: form?.deathDate,
                birthPlace: form?.birthPlace,
              }"
              :existing-bio="form?.bio"
              @close="showBioWizard = false"
              @bio-generated="handleBioGenerated"
            />

            <!-- Continue button -->
            <button
              v-if="!isEditingExisting"
              @click="advanceSection"
              class="w-full mt-3 py-2 text-sm font-medium rounded-lg bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-colors"
            >
              Continue
            </button>
          </div>
        </div>

        <!-- Birth Family Section (only for founders - non-founders skip this) -->
        <div v-if="!isEditingExisting && isFounder" class="border-b border-theme">
          <button
            @click="editSection('family')"
            class="w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors"
            :class="{
              'hover:bg-theme-tertiary/50': !isSectionLocked('family'),
              'opacity-50 cursor-not-allowed': isSectionLocked('family'),
              'bg-theme-tertiary/30': isSectionActive('family')
            }"
            :disabled="isSectionLocked('family')"
          >
            <!-- Completion indicator -->
            <div
              class="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-medium"
              :class="{
                'bg-green-500 text-white': isSectionCompleted('family'),
                'bg-[var(--accent-bg)] text-white': isSectionActive('family') && !isSectionCompleted('family'),
                'bg-theme-tertiary text-theme-muted': isSectionLocked('family')
              }"
            >
              <svg v-if="isSectionCompleted('family')" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
              <span v-else>4</span>
            </div>
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-theme-primary">{{ getSectionLabel('family') }}</span>
              <div
                v-if="isSectionCompleted('family') && !isSectionActive('family')"
                class="text-xs text-theme-muted truncate mt-0.5"
              >
                {{ getSectionSummary('family') }}
              </div>
            </div>
          </button>
          <div v-show="isSectionActive('family')" class="px-4 pb-3 space-y-2.5">

            <!-- FOUNDER MODE: Manual family selection -->
            <template v-if="isFounder">
              <!-- Selected founder family -->
              <div v-if="derivedFamilyInfo.familyName" class="flex items-center justify-between p-2.5 bg-green-500/10 border border-green-500/30 rounded-lg">
                <div class="flex items-center gap-2">
                  <svg class="w-4 h-4 text-green-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                  </svg>
                  <span class="text-sm font-medium text-green-400">{{ derivedFamilyInfo.familyName }}</span>
                  <span v-if="derivedFamilyInfo.familyOrigin" class="text-xs text-theme-muted">· {{ derivedFamilyInfo.familyOrigin }}</span>
                </div>
                <button
                  @click="clearFounderFamily"
                  class="p-1 text-theme-muted hover:text-red-400 transition-colors shrink-0"
                  title="Change family"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- No family / Unknown selected -->
              <div v-else-if="founderNoFamily" class="flex items-center justify-between p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-4 h-4 text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div class="min-w-0">
                    <span class="text-sm font-medium text-amber-400">No family / Unknown</span>
                    <div class="text-xs text-theme-muted">
                      Person will appear in tree via relationships only
                    </div>
                  </div>
                </div>
                <button
                  @click="clearFounderFamily"
                  class="p-1 text-theme-muted hover:text-red-400 transition-colors shrink-0"
                  title="Change"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- Family search for founder -->
              <div v-else class="relative">
                <label class="block text-xs text-theme-muted mb-1">Select or create family</label>
                <input
                  v-model="familySearch"
                  @focus="openFamilyDropdown"
                  @blur="hideFamilyDropdown"
                  @keydown="handleFounderFamilyKeydown"
                  type="text"
                  placeholder="Type family name..."
                  class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                         placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                />
                <!-- Family dropdown -->
                <div
                  v-if="showFamilyDropdown"
                  class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme rounded-lg shadow-lg z-50 max-h-48 overflow-y-auto"
                >
                  <div
                    v-for="(familyData, index) in filteredFamilies"
                    :key="familyData.family.id"
                    @mousedown.prevent="selectFounderFamily(familyData)"
                    @mouseenter="founderFamilyHighlightIndex = index"
                    class="px-3 py-2 text-sm text-theme-primary cursor-pointer border-b border-theme first:rounded-t-lg"
                    :class="{ 'bg-[var(--accent-bg)]/20': founderFamilyHighlightIndex === index }"
                  >
                    <div class="flex items-center gap-2">
                      <span class="font-medium">{{ familyData.family.name }}</span>
                      <span v-if="familyData.family.birthPlace" class="text-xs text-theme-muted">
                        ({{ familyData.family.birthPlace }})
                      </span>
                    </div>
                    <div v-if="familyData.founder" class="text-xs text-theme-muted">
                      {{ getDisplayName(familyData.founder) }}
                    </div>
                  </div>
                  <div v-if="filteredFamilies.length === 0 && familySearch.trim()" class="px-3 py-2 text-sm text-theme-muted">
                    No families found
                  </div>
                  <!-- No family / Unknown option -->
                  <div
                    @mousedown.prevent="selectFounderNoFamily"
                    @mouseenter="founderFamilyHighlightIndex = filteredFamilies.length"
                    class="px-3 py-2 text-sm text-theme-secondary cursor-pointer flex items-center gap-2 border-t border-theme"
                    :class="{ 'bg-[var(--accent-bg)]/20': founderFamilyHighlightIndex === filteredFamilies.length }"
                  >
                    <svg class="w-4 h-4 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>No family / Unknown</span>
                  </div>
                  <div
                    v-if="familySearch.trim()"
                    @mousedown.prevent="createFounderFamily"
                    @mouseenter="founderFamilyHighlightIndex = filteredFamilies.length + 1"
                    class="px-3 py-2 text-sm text-[var(--accent-bg)] cursor-pointer flex items-center gap-2 border-t border-theme rounded-b-lg"
                    :class="{ 'bg-[var(--accent-bg)]/20': founderFamilyHighlightIndex === filteredFamilies.length + 1 }"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                    </svg>
                    Create "{{ familySearch.trim().toUpperCase() }}" family
                  </div>
                </div>
              </div>

              <!-- Help text for founder -->
              <div class="text-xs text-theme-muted">
                This person has no parents, so they're a family founder. Select their family, or choose "Unknown" if not known.
              </div>
            </template>

            <!-- Continue button -->
            <button
              @click="advanceSection"
              :disabled="!canCompleteSection('family')"
              class="w-full mt-3 py-2 text-sm font-medium rounded-lg transition-colors"
              :class="canCompleteSection('family')
                ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90'
                : 'bg-theme-tertiary text-theme-muted cursor-not-allowed'"
            >
              Continue
            </button>
          </div>
        </div>

        <!-- Connections Section (only for new nodes) -->
        <div v-if="!isEditingExisting" class="border-b border-theme">
          <button
            @click="editSection('connections')"
            class="w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors"
            :class="{
              'hover:bg-theme-tertiary/50': !isSectionLocked('connections'),
              'opacity-50 cursor-not-allowed': isSectionLocked('connections'),
              'bg-theme-tertiary/30': isSectionActive('connections')
            }"
            :disabled="isSectionLocked('connections')"
          >
            <!-- Completion indicator -->
            <div
              class="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-medium"
              :class="{
                'bg-green-500 text-white': isSectionCompleted('connections'),
                'bg-[var(--accent-bg)] text-white': isSectionActive('connections') && !isSectionCompleted('connections'),
                'bg-theme-tertiary text-theme-muted': isSectionLocked('connections')
              }"
            >
              <svg v-if="isSectionCompleted('connections')" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
              <span v-else>{{ isFounder ? '5' : '4' }}</span>
            </div>
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-theme-primary">{{ getSectionLabel('connections') }}</span>
              <div
                v-if="isSectionCompleted('connections') && !isSectionActive('connections')"
                class="text-xs text-theme-muted truncate mt-0.5"
              >
                {{ getSectionSummary('connections') }}
              </div>
            </div>
          </button>
          <div v-show="isSectionActive('connections')" class="px-4 pb-3 space-y-2.5">
            <!-- Targeting mode indicator -->
            <div
              v-if="isTargetingMode && targetingType"
              class="p-2.5 bg-blue-500/20 border border-blue-500/40 rounded-lg text-sm"
            >
              <div class="flex items-center justify-between">
                <span class="text-blue-400">
                  Click a person to add as {{ getConnectionTypeLabel(targetingType) }}
                </span>
                <button
                  @click="cancelTargeting"
                  class="text-xs text-blue-400 hover:text-blue-300 underline"
                >
                  Cancel
                </button>
              </div>
            </div>

            <!-- Add connection buttons -->
            <div v-else-if="!showConnectionPicker" class="space-y-2">
              <div class="text-xs text-theme-muted mb-2">Add a connection:</div>
              <div class="flex flex-wrap gap-2">
                <button
                  @click="openConnectionPicker('parent')"
                  class="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/40 hover:bg-blue-500/30 transition-colors"
                >
                  <span class="w-2 h-2 rounded-full bg-blue-500"></span>
                  Parent
                </button>
                <button
                  @click="openConnectionPicker('child')"
                  class="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-green-500/20 text-green-400 border border-green-500/40 hover:bg-green-500/30 transition-colors"
                >
                  <span class="w-2 h-2 rounded-full bg-green-500"></span>
                  Child
                </button>
                <button
                  @click="openConnectionPicker('spouse')"
                  class="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-pink-500/20 text-pink-400 border border-pink-500/40 hover:bg-pink-500/30 transition-colors"
                >
                  <span class="w-2 h-2 rounded-full bg-pink-500"></span>
                  Spouse
                </button>
              </div>
              <div v-if="pendingConnections.length === 0" class="text-xs text-amber-400 mt-2">
                Add at least one connection to save.
              </div>
            </div>

            <!-- Connection picker (search for person) -->
            <div v-else class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs text-theme-muted">
                  Select {{ getConnectionTypeLabel(connectionTypeToAdd) }}:
                </span>
                <button
                  @click="showConnectionPicker = false"
                  class="text-xs text-theme-muted hover:text-theme-primary"
                >
                  Cancel
                </button>
              </div>
              <input
                v-model="connectionSearchQuery"
                type="text"
                placeholder="Search by name..."
                class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                       placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                autofocus
              />
              <div class="max-h-40 overflow-y-auto space-y-1">
                <button
                  v-for="person in availablePersonsForConnection"
                  :key="person.id"
                  @click="selectPersonForConnection(person.id!)"
                  class="w-full flex items-center gap-2 px-2.5 py-2 text-left text-sm rounded-lg hover:bg-theme-tertiary transition-colors"
                >
                  <div
                    class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium shrink-0"
                    :class="person.gender === 'male' ? 'bg-blue-500/20 text-blue-400' : person.gender === 'female' ? 'bg-pink-500/20 text-pink-400' : 'bg-gray-500/20 text-gray-400'"
                  >
                    {{ (person.firstName?.[0] || '?').toUpperCase() }}
                  </div>
                  <div class="min-w-0">
                    <div class="text-theme-primary truncate">{{ person.firstName }} {{ person.lastName }}</div>
                  </div>
                </button>
                <div v-if="availablePersonsForConnection.length === 0" class="text-xs text-theme-muted text-center py-2">
                  No matching persons found
                </div>
              </div>
            </div>

            <!-- Connections list -->
            <div v-if="pendingConnections.length > 0" class="space-y-2">
              <div
                v-for="(conn, index) in pendingConnections"
                :key="index"
                class="flex items-center justify-between p-2.5 bg-theme-tertiary rounded-lg"
              >
                <div class="flex items-center gap-2">
                  <span
                    :class="[getConnectionColor(conn.type), 'px-1.5 py-0.5 rounded text-xs text-white font-medium']"
                  >
                    {{ getConnectionTypeLabel(conn.type) }}
                  </span>
                  <span class="text-sm text-theme-primary truncate">{{ conn.targetPersonName }}</span>
                </div>
                <button
                  @click="removeConnection(index)"
                  class="p-1 text-theme-muted hover:text-red-400 transition-colors shrink-0"
                  title="Remove"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Family Section (only for editing existing persons) -->
        <div v-if="isEditingExisting" class="border-b border-theme">
          <button
            @click="editSection('family')"
            class="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-theme-tertiary/50 transition-colors"
          >
            <span class="text-sm font-medium text-theme-primary">
              Birth Family
              <span v-if="currentEditingFamily" class="text-xs text-theme-muted ml-1">
                ({{ currentEditingFamily.family.name }})
              </span>
              <span v-else class="text-xs text-amber-400 ml-1">(unknown)</span>
            </span>
            <svg
              class="w-4 h-4 text-theme-muted transition-transform"
              :class="{ 'rotate-180': expandedSections.family }"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div v-show="expandedSections.family" class="px-4 pb-3 space-y-2.5">
            <!-- Current family display -->
            <div v-if="currentEditingFamily" class="flex items-center justify-between p-2.5 bg-green-500/10 border border-green-500/30 rounded-lg">
              <div class="flex items-center gap-2 min-w-0">
                <svg class="w-4 h-4 text-green-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                </svg>
                <div class="min-w-0">
                  <span class="text-sm font-medium text-green-400">{{ currentEditingFamily.family.name }}</span>
                  <span v-if="currentEditingFamily.family.birthPlace" class="text-xs text-theme-muted ml-2">
                    {{ currentEditingFamily.family.birthPlace }}
                  </span>
                  <div v-if="currentEditingFamily.founder" class="text-xs text-theme-muted truncate">
                    Founder: {{ getDisplayName(currentEditingFamily.founder) }}
                  </div>
                </div>
              </div>
              <button
                @click="clearEditingFamily"
                :disabled="isUpdatingFamily"
                class="p-1 text-theme-muted hover:text-red-400 transition-colors shrink-0 disabled:opacity-50"
                title="Remove family"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- No family / Unknown display -->
            <div v-else class="flex items-center justify-between p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg">
              <div class="flex items-center gap-2 min-w-0">
                <svg class="w-4 h-4 text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div class="min-w-0">
                  <span class="text-sm font-medium text-amber-400">No family / Unknown</span>
                  <div class="text-xs text-theme-muted">
                    Person will appear in tree via relationships only
                  </div>
                </div>
              </div>
            </div>

            <!-- Family search/selection -->
            <div class="relative">
              <label class="block text-xs text-theme-muted mb-1">
                {{ currentEditingFamily ? 'Change family' : 'Select or create family' }}
              </label>
              <input
                v-model="editingFamilySearch"
                @focus="openEditingFamilyDropdown"
                @blur="hideEditingFamilyDropdown"
                @keydown="handleEditingFamilyKeydown"
                type="text"
                :placeholder="currentEditingFamily ? 'Search for different family...' : 'Type family name...'"
                class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                       placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent"
                :disabled="isUpdatingFamily"
              />
              <!-- Family dropdown -->
              <div
                v-if="showEditingFamilyDropdown && !isUpdatingFamily"
                class="absolute left-0 right-0 mt-1 bg-theme-secondary border border-theme rounded-lg shadow-lg z-50 max-h-48 overflow-y-auto"
              >
                <div
                  v-for="(familyData, index) in filteredEditingFamilies"
                  :key="familyData.family.id"
                  @mousedown.prevent="selectEditingFamily(familyData)"
                  @mouseenter="editingFamilyHighlightIndex = index"
                  class="px-3 py-2 text-sm text-theme-primary cursor-pointer border-b border-theme first:rounded-t-lg"
                  :class="{
                    'bg-green-500/10': familyData.family.id === editingFamilyId && editingFamilyHighlightIndex !== index,
                    'bg-[var(--accent-bg)]/20': editingFamilyHighlightIndex === index
                  }"
                >
                  <div class="flex items-center gap-2">
                    <span class="font-medium">{{ familyData.family.name }}</span>
                    <span v-if="familyData.family.id === editingFamilyId" class="text-xs text-green-400">(current)</span>
                    <span v-else-if="familyData.family.birthPlace" class="text-xs text-theme-muted">
                      ({{ familyData.family.birthPlace }})
                    </span>
                  </div>
                  <div v-if="familyData.founder" class="text-xs text-theme-muted">
                    {{ getDisplayName(familyData.founder) }}
                  </div>
                </div>
                <div v-if="filteredEditingFamilies.length === 0 && editingFamilySearch.trim()" class="px-3 py-2 text-sm text-theme-muted">
                  No families found
                </div>
                <!-- No family / Unknown option -->
                <div
                  @mousedown.prevent="selectNoFamily"
                  @mouseenter="editingFamilyHighlightIndex = filteredEditingFamilies.length"
                  class="px-3 py-2 text-sm text-theme-secondary cursor-pointer flex items-center gap-2 border-t border-theme"
                  :class="{
                    'bg-amber-500/10': editingFamilyId === undefined && currentEditingFamily === null && editingFamilyHighlightIndex !== filteredEditingFamilies.length,
                    'bg-[var(--accent-bg)]/20': editingFamilyHighlightIndex === filteredEditingFamilies.length
                  }"
                >
                  <svg class="w-4 h-4 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>No family / Unknown</span>
                  <span v-if="editingFamilyId === undefined && currentEditingFamily === null" class="text-xs text-amber-400 ml-auto">(current)</span>
                </div>
                <div
                  v-if="editingFamilySearch.trim()"
                  @mousedown.prevent="createEditingFamily"
                  @mouseenter="editingFamilyHighlightIndex = filteredEditingFamilies.length + 1"
                  class="px-3 py-2 text-sm text-[var(--accent-bg)] cursor-pointer flex items-center gap-2 border-t border-theme rounded-b-lg"
                  :class="{ 'bg-[var(--accent-bg)]/20': editingFamilyHighlightIndex === filteredEditingFamilies.length + 1 }"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                  </svg>
                  Create "{{ editingFamilySearch.trim().toUpperCase() }}" family
                </div>
              </div>
            </div>

            <!-- Loading indicator -->
            <div v-if="isUpdatingFamily" class="text-xs text-theme-muted italic">
              Updating family...
            </div>
          </div>
        </div>

        <!-- Relationships Section (only for editing existing persons) -->
        <div v-if="isEditingExisting" class="border-b border-theme">
          <button
            @click="editSection('relationships')"
            class="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-theme-tertiary/50 transition-colors"
          >
            <span class="text-sm font-medium text-theme-primary">
              Relationships
              <span class="text-xs text-theme-muted ml-1">({{ existingRelationships.length }})</span>
            </span>
            <svg
              class="w-4 h-4 text-theme-muted transition-transform"
              :class="{ 'rotate-180': expandedSections.relationships }"
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div v-show="expandedSections.relationships" class="px-4 pb-3">
            <!-- Loading state -->
            <div v-if="isLoadingRelationships" class="text-xs text-theme-muted italic">
              Loading relationships...
            </div>

            <!-- Relationships list -->
            <div v-else-if="sortedRelationships.length > 0" class="space-y-1.5">
              <div
                v-for="rel in sortedRelationships"
                :key="rel.id"
                class="flex items-center justify-between group"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-xs text-theme-muted w-16 flex-shrink-0">{{ getRelationshipLabel(rel) }}</span>
                  <button
                    v-if="getRelatedPerson(rel)"
                    @click="navigateToRelated(getRelatedPerson(rel)!.id!)"
                    class="text-sm text-theme-primary hover:underline truncate"
                  >
                    {{ getDisplayName(getRelatedPerson(rel)!) }}
                  </button>
                </div>
                <button
                  @click="deleteRelationship(rel.id!)"
                  class="text-xs text-theme-muted hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Remove relationship"
                >
                  ×
                </button>
              </div>
            </div>

            <!-- Empty state -->
            <p v-else class="text-xs text-theme-muted italic">
              No relationships defined.
            </p>
          </div>
        </div>
      </div>

      <!-- Footer with actions -->
      <div class="px-4 py-3 border-t border-theme space-y-2 shrink-0">
        <button
          @click="handleSave"
          :disabled="(isLinkingMode ? pendingConnections.length === 0 : !canSave) || isSaving"
          class="w-full py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg
                 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed
                 transition-opacity font-medium text-sm"
        >
          {{ isSaving ? 'Saving...' : (isEditingExisting ? 'Save Changes' : (isLinkingMode ? 'Link Person' : 'Save Person')) }}
        </button>
        <div class="flex gap-2">
          <button
            @click="handleCancel"
            class="flex-1 py-2 border border-theme text-theme-secondary rounded-lg
                   hover:bg-theme-tertiary hover:text-theme-primary transition-colors text-sm"
          >
            Cancel
          </button>
          <button
            v-if="isEditingExisting"
            @click="deletePerson"
            :disabled="isDeletingPerson"
            class="px-4 py-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg
                   border border-red-400/30 transition-colors text-sm disabled:opacity-50"
          >
            {{ isDeletingPerson ? 'Deleting...' : 'Delete' }}
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- Profile Picture Picker Popup -->
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="showProfilePicturePicker"
        class="fixed inset-0 z-[1300] flex items-center justify-center p-4"
        @click.self="closeProfilePicturePicker"
      >
        <!-- Backdrop -->
        <div class="absolute inset-0 bg-black/60" @click="closeProfilePicturePicker"></div>

        <!-- Modal -->
        <div class="relative bg-theme-secondary rounded-lg shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
          <!-- Header -->
          <div class="p-4 border-b border-theme flex items-center justify-between shrink-0">
            <h3 class="text-lg font-semibold text-theme-primary">Profile Picture</h3>
            <button
              @click="closeProfilePicturePicker"
              class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
            >
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Content -->
          <div class="p-4 overflow-y-auto flex-1">
            <!-- Loading -->
            <div v-if="isLoadingTags" class="text-center py-8 text-theme-muted">
              Loading photos...
            </div>

            <!-- Upload new photo form -->
            <div v-else-if="showUploadPhoto" class="space-y-4">
              <input
                ref="photoFileInput"
                type="file"
                accept="image/*"
                @change="handlePhotoFileSelect"
                class="hidden"
              />

              <div v-if="!newPhotoPreview">
                <button
                  @click="photoFileInput?.click()"
                  class="w-full py-8 border-2 border-dashed border-theme hover:border-theme-strong rounded-lg text-theme-muted hover:text-theme-primary transition-colors flex flex-col items-center gap-2"
                >
                  <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span class="text-sm">Click to select image</span>
                </button>
              </div>

              <div v-else class="space-y-3">
                <div class="relative">
                  <img :src="newPhotoPreview" class="w-full rounded-lg" alt="Preview" />
                  <button
                    @click="clearPhotoPreview"
                    class="absolute top-2 right-2 p-1.5 bg-black/60 rounded-full text-white hover:bg-black/80"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <div>
                  <label class="block text-xs text-theme-muted mb-1">Date (optional)</label>
                  <input
                    v-model="newPhotoDate"
                    type="date"
                    class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                  />
                </div>
                <div>
                  <label class="block text-xs text-theme-muted mb-1">Location (optional)</label>
                  <input
                    v-model="newPhotoLocation"
                    type="text"
                    placeholder="e.g., Paris, France"
                    class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                  />
                </div>
                <div>
                  <label class="block text-xs text-theme-muted mb-1">Description (optional)</label>
                  <input
                    v-model="newPhotoDescription"
                    type="text"
                    placeholder="Brief description"
                    class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                  />
                </div>
              </div>
            </div>

            <!-- Tag selection grid -->
            <div v-else>
              <div v-if="personTags.length > 0" class="mb-4">
                <p class="text-xs text-theme-muted mb-3">Select from existing photos:</p>
                <div class="grid grid-cols-4 gap-2">
                  <button
                    v-for="tag in personTags"
                    :key="tag.id"
                    @click="setProfilePicture(tag.id!); closeProfilePicturePicker()"
                    class="relative aspect-square rounded-lg overflow-hidden border-2 transition-all hover:scale-105"
                    :class="tag.id === currentProfileTagId ? 'border-[var(--accent-bg)] ring-2 ring-[var(--accent-bg)]/30' : 'border-transparent hover:border-theme-strong'"
                  >
                    <img
                      v-if="tag.photoUrl"
                      :src="tag.photoUrl"
                      class="w-full h-full object-cover"
                      alt=""
                    />
                    <div v-else class="w-full h-full bg-theme-tertiary flex items-center justify-center text-theme-muted">
                      ?
                    </div>
                    <div
                      v-if="tag.id === currentProfileTagId"
                      class="absolute inset-0 bg-[var(--accent-bg)]/30 flex items-center justify-center"
                    >
                      <svg class="w-6 h-6 text-white drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  </button>
                </div>
              </div>

              <div v-else class="text-center py-6 text-theme-muted text-sm">
                No tagged photos available.
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="p-4 border-t border-theme flex items-center justify-between shrink-0">
            <div>
              <button
                v-if="currentProfilePicUrl && !showUploadPhoto"
                @click="removeProfilePicture(); closeProfilePicturePicker()"
                class="text-sm text-red-400 hover:text-red-300"
              >
                Remove photo
              </button>
            </div>
            <div class="flex gap-2">
              <button
                v-if="showUploadPhoto"
                @click="cancelPhotoUpload"
                class="px-4 py-2 text-sm text-theme-muted hover:text-theme-primary"
              >
                Back
              </button>
              <button
                v-if="showUploadPhoto && newPhotoPreview"
                @click="uploadAndSetProfilePicture"
                :disabled="uploadingPhoto"
                class="px-4 py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded text-sm hover:opacity-90 disabled:opacity-50"
              >
                {{ uploadingPhoto ? 'Uploading...' : 'Set as Profile' }}
              </button>
              <button
                v-if="!showUploadPhoto"
                @click="showUploadPhoto = true"
                class="px-4 py-2 bg-theme-tertiary text-theme-primary rounded text-sm hover:bg-theme-primary/10"
              >
                Upload new
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.slide-in-enter-active,
.slide-in-leave-active {
  transition: transform 0.3s ease-out;
}

.slide-in-enter-from,
.slide-in-leave-to {
  transform: translateX(100%);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease-out;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
