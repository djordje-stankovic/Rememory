<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { BuilderFormData } from '../../types/treeBuilder'
import { getGenerationLabel } from '../../types/treeBuilder'
import type { Person, Relationship } from '../../types'
import { getDisplayName } from '../../types'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import CopyFromTreeModal from './CopyFromTreeModal.vue'
import { useSmartSearch, type ScoredPerson } from '../../composables/useSmartSearch'
import { useFamilyTree } from '../../composables/useFamilyTree'

// Initialize smart search
const { rebuildIndex, search: smartSearch, isIndexReady } = useSmartSearch()
const { allPersons: familyTreePersons } = useFamilyTree()

const props = defineProps<{
  isOpen: boolean
  generation: number
  initialLastName?: string
  familyId?: number  // Current user's family ID for filtering
}>()

const emit = defineEmits<{
  'close': []
  'save': [data: Partial<BuilderFormData>]
  'copyPersons': [persons: Person[], relationships: Relationship[], sourcePersonId: number, targetGeneration: number, connectionType: 'parent' | 'child' | 'spouse']
}>()

// Tab state
const activeTab = ref<'create' | 'link'>('create')

// Create new form state
const firstName = ref('')
const lastName = ref('')
const gender = ref<'male' | 'female' | ''>('')
const birthPlace = ref('')
const firstNameInput = ref<HTMLInputElement | null>(null)

// Link existing state
const searchQuery = ref('')
const searchResults = ref<ScoredPerson[]>([])
const selectedPerson = ref<Person | null>(null)
const allPersons = ref<Person[]>([])
const allRelationships = ref<Relationship[]>([])
const showCopyModal = ref(false)

// Load all persons and relationships for search
async function loadPersons() {
  allPersons.value = await personRepository.getAll()
  allRelationships.value = await relationshipRepository.getAll()
  console.log('Loaded', allPersons.value.length, 'persons and', allRelationships.value.length, 'relationships for search')

  // Get user's family members from the family tree composable
  const userFamilyPersons = familyTreePersons.value || []

  // Rebuild the smart search index
  rebuildIndex(allPersons.value, allRelationships.value, userFamilyPersons)
  console.log('Search index rebuilt')
}

// Search persons using smart search
async function performSearch() {
  const query = searchQuery.value.trim()
  if (!query) {
    searchResults.value = []
    return
  }

  // Reload persons to get latest data if needed
  if (allPersons.value.length === 0 || !isIndexReady.value) {
    await loadPersons()
  }

  console.log('Smart searching for:', query, 'in', allPersons.value.length, 'persons')

  // Filter out persons already in user's family before searching
  const searchablePersons = allPersons.value.filter(p => {
    // Exclude persons already in user's family (they're already on the tree)
    if (props.familyId && p.familyId === props.familyId) return false
    return true
  })

  // Use smart search with family matching and location scoring
  const results = smartSearch(query, searchablePersons, 20)

  console.log('Smart search found', results.length, 'results')
  results.forEach((r, i) => {
    console.log(`  ${i + 1}. ${getDisplayName(r.person)} - score: ${r.score}`,
      r.matchedRelativeNames ? `(matches: ${r.matchedRelativeNames.join(', ')})` : '',
      r.signals.locationMatch > 0 ? `(loc: +${r.signals.locationMatch})` : ''
    )
  })

  searchResults.value = results
}

// Watch search query with debounce
let searchTimeout: ReturnType<typeof setTimeout> | null = null
watch(searchQuery, () => {
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    performSearch()
  }, 150) // Small debounce for better UX
})

// Reset form when opened
watch(() => props.isOpen, async (open) => {
  if (open) {
    activeTab.value = 'create'
    firstName.value = ''
    lastName.value = props.initialLastName || ''
    gender.value = ''
    birthPlace.value = ''
    searchQuery.value = ''
    searchResults.value = []
    selectedPerson.value = null
    await loadPersons()
    setTimeout(() => firstNameInput.value?.focus(), 100)
  }
})

// Switch to link tab and refresh persons list
async function switchToLinkTab() {
  activeTab.value = 'link'
  // Always refresh persons when switching to link tab
  await loadPersons()
}

const canSave = computed(() => {
  return firstName.value.trim() !== '' &&
         lastName.value.trim() !== '' &&
         gender.value !== ''
})

// Select a person - show copy modal
function selectPerson(person: Person) {
  selectedPerson.value = person
  showCopyModal.value = true
}

// Handle copy from tree modal
function handleCopyPersons(persons: Person[], relationships: Relationship[]) {
  console.log('QuickAddForm.handleCopyPersons:', persons.length, 'persons,', relationships.length, 'relationships')
  console.log('Source person:', selectedPerson.value?.firstName, selectedPerson.value?.lastName, 'ID:', selectedPerson.value?.id)
  console.log('Target generation:', props.generation)

  showCopyModal.value = false

  // Determine connection type based on generation
  // If target generation < 0, we're adding a parent (ancestor)
  // If target generation > 0, we're adding a child (descendant)
  // If target generation === 0, we're adding at same level (spouse or sibling)
  let connectionType: 'parent' | 'child' | 'spouse' = 'spouse'
  if (props.generation < 0) {
    connectionType = 'parent' // Adding an ancestor
  } else if (props.generation > 0) {
    connectionType = 'child' // Adding a descendant
  }

  console.log('Connection type:', connectionType)

  const sourcePersonId = selectedPerson.value?.id
  if (sourcePersonId) {
    emit('copyPersons', persons, relationships, sourcePersonId, props.generation, connectionType)
  }
  emit('close')
}

// Close copy modal
function handleCloseCopyModal() {
  showCopyModal.value = false
}

const generationLabel = computed(() => getGenerationLabel(props.generation))

// Progress indicator
const completedFields = computed(() => {
  let count = 0
  if (firstName.value.trim()) count++
  if (lastName.value.trim()) count++
  if (gender.value) count++
  return count
})

function handleSave() {
  if (!canSave.value) return

  emit('save', {
    firstName: firstName.value.trim(),
    lastName: lastName.value.trim(),
    gender: gender.value,
    birthPlace: birthPlace.value.trim() || undefined
  })
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' && canSave.value) {
    handleSave()
  }
  if (e.key === 'Escape') {
    emit('close')
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="isOpen" class="modal-backdrop" @click.self="emit('close')">
        <div class="modal-container" @keydown="handleKeyDown">
          <!-- Header -->
          <div class="modal-header">
            <button class="back-btn" @click="emit('close')" title="Nazad (Esc)">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M19 12H5M12 19l-7-7 7-7"/>
              </svg>
            </button>
            <div class="header-content">
              <h2>Dodaj osobu</h2>
              <div class="generation-tag">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
                {{ generationLabel }}
              </div>
            </div>
            <div v-if="activeTab === 'create'" class="progress-ring">
              <svg viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="16" fill="none" stroke="#e5e7eb" stroke-width="3"/>
                <circle
                  cx="18" cy="18" r="16"
                  fill="none"
                  stroke="#10b981"
                  stroke-width="3"
                  stroke-linecap="round"
                  :stroke-dasharray="`${(completedFields / 3) * 100}, 100`"
                  transform="rotate(-90 18 18)"
                />
              </svg>
              <span>{{ completedFields }}/3</span>
            </div>
          </div>

          <!-- Tabs -->
          <div class="tabs-container">
            <button
              class="tab-btn"
              :class="{ active: activeTab === 'create' }"
              @click="activeTab = 'create'"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 5v14M5 12h14"/>
              </svg>
              Kreiraj novu
            </button>
            <button
              class="tab-btn"
              :class="{ active: activeTab === 'link' }"
              @click="switchToLinkTab"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
              Poveži postojeću
            </button>
          </div>

          <!-- Create New Tab Content -->
          <div v-if="activeTab === 'create'" class="modal-body">
            <!-- Name Section -->
            <div class="form-section">
              <div class="section-label">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                Osnovni podaci
              </div>

              <div class="input-group">
                <div class="input-field">
                  <label for="firstName">Ime</label>
                  <input
                    id="firstName"
                    ref="firstNameInput"
                    v-model="firstName"
                    type="text"
                    placeholder="Unesite ime..."
                    autocomplete="off"
                    :class="{ filled: firstName.trim() }"
                  />
                  <div class="field-check" v-if="firstName.trim()">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                </div>

                <div class="input-field">
                  <label for="lastName">Prezime</label>
                  <input
                    id="lastName"
                    v-model="lastName"
                    type="text"
                    placeholder="Unesite prezime..."
                    autocomplete="off"
                    :class="{ filled: lastName.trim() }"
                  />
                  <div class="field-check" v-if="lastName.trim()">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            <!-- Gender Section -->
            <div class="form-section">
              <div class="section-label">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <path d="M12 8v8M8 12h8"/>
                </svg>
                Pol
              </div>

              <div class="gender-selector">
                <button
                  type="button"
                  class="gender-option male"
                  :class="{ selected: gender === 'male' }"
                  @click="gender = 'male'"
                >
                  <div class="gender-avatar">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <circle cx="12" cy="7" r="4"/>
                      <path d="M5.5 21v-2a6.5 6.5 0 0 1 13 0v2"/>
                    </svg>
                  </div>
                  <span class="gender-label">Muško</span>
                  <div class="select-indicator" v-if="gender === 'male'">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                </button>

                <button
                  type="button"
                  class="gender-option female"
                  :class="{ selected: gender === 'female' }"
                  @click="gender = 'female'"
                >
                  <div class="gender-avatar">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <circle cx="12" cy="7" r="4"/>
                      <path d="M5.5 21v-2a6.5 6.5 0 0 1 13 0v2"/>
                    </svg>
                  </div>
                  <span class="gender-label">Žensko</span>
                  <div class="select-indicator" v-if="gender === 'female'">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                </button>
              </div>
            </div>

            <!-- Optional Location -->
            <div class="form-section optional-section">
              <div class="section-label">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                  <circle cx="12" cy="10" r="3"/>
                </svg>
                Mesto rođenja
                <span class="optional-badge">Opciono</span>
              </div>

              <div class="input-field location-field">
                <input
                  v-model="birthPlace"
                  type="text"
                  placeholder="npr. Beograd, Srbija"
                  autocomplete="off"
                />
                <div class="location-hint">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="16" x2="12" y2="12"/>
                    <line x1="12" y1="8" x2="12.01" y2="8"/>
                  </svg>
                  Koristi se za prikaz na mapi
                </div>
              </div>
            </div>
          </div>

          <!-- Link Existing Tab Content -->
          <div v-else class="modal-body link-body">
            <div class="search-section">
              <div class="section-label">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"/>
                  <path d="M21 21l-4.35-4.35"/>
                </svg>
                Pretraži postojeće osobe
              </div>

              <div class="search-input-wrapper">
                <svg class="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"/>
                  <path d="M21 21l-4.35-4.35"/>
                </svg>
                <input
                  v-model="searchQuery"
                  type="text"
                  placeholder="Unesite ime ili prezime..."
                  autocomplete="off"
                  class="search-input"
                />
              </div>

              <!-- Search Results -->
              <div v-if="searchQuery && searchResults.length > 0" class="search-results">
                <div
                  v-for="result in searchResults"
                  :key="result.person.id"
                  class="search-result-item"
                  :class="{ 'has-match': result.matchedRelativeNames && result.matchedRelativeNames.length > 0 }"
                  @click="selectPerson(result.person)"
                >
                  <div class="person-avatar" :class="result.person.gender || 'unknown'">
                    {{ result.person.firstName?.charAt(0) || '?' }}
                  </div>
                  <div class="person-info">
                    <div class="person-name">{{ getDisplayName(result.person) }}</div>
                    <div class="person-details">
                      <span v-if="result.person.birthDate">Rođ. {{ result.person.birthDate.substring(0, 4) }}</span>
                      <span v-if="result.person.deathDate">- {{ result.person.deathDate.substring(0, 4) }}</span>
                      <span v-if="result.person.birthPlace">{{ result.person.birthPlace }}</span>
                    </div>
                    <!-- Show matched relatives - this is the key feature! -->
                    <div v-if="result.matchedRelativeNames && result.matchedRelativeNames.length > 0" class="matched-relatives">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
                      </svg>
                      <span>Povezan sa: {{ result.matchedRelativeNames.slice(0, 2).join(', ') }}</span>
                      <span v-if="result.matchedRelativeNames.length > 2" class="more-matches">+{{ result.matchedRelativeNames.length - 2 }}</span>
                    </div>
                    <!-- Location match indicator -->
                    <div v-else-if="result.signals.locationMatch > 0" class="location-match">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                        <circle cx="12" cy="10" r="3"/>
                      </svg>
                      <span>Blizu tvoje lokacije</span>
                    </div>
                    <div v-else-if="result.person.bio" class="person-bio">{{ result.person.bio.substring(0, 60) }}{{ result.person.bio.length > 60 ? '...' : '' }}</div>
                  </div>
                  <div class="view-tree-btn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M9 18l6-6-6-6"/>
                    </svg>
                  </div>
                </div>
              </div>

              <!-- No Results -->
              <div v-else-if="searchQuery && searchResults.length === 0" class="no-results">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <circle cx="11" cy="11" r="8"/>
                  <path d="M21 21l-4.35-4.35"/>
                </svg>
                <p>Nema rezultata za "{{ searchQuery }}"</p>
              </div>

              <!-- Initial State -->
              <div v-else class="search-hint">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
                <p>Pretraži bazu da pronađeš osobu koja već postoji i poveži je sa svojim stablom.</p>
              </div>
            </div>
          </div>

          <!-- Footer for Create Tab -->
          <div v-if="activeTab === 'create'" class="modal-footer">
            <div class="footer-hint">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9"/>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
              </svg>
              Više detalja možeš dodati kasnije
            </div>
            <button
              class="save-btn"
              :class="{ ready: canSave }"
              :disabled="!canSave"
              @click="handleSave"
            >
              <span>Dodaj osobu</span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M5 12h14M12 5l7 7-7 7"/>
              </svg>
            </button>
          </div>

          <!-- Footer for Link Tab -->
          <div v-else class="modal-footer">
            <div class="footer-hint">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="16" x2="12" y2="12"/>
                <line x1="12" y1="8" x2="12.01" y2="8"/>
              </svg>
              Klikni na osobu da vidiš njeno stablo i izabereš koga kopiraš
            </div>
            <button
              class="cancel-btn-footer"
              @click="emit('close')"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Copy from tree modal -->
    <CopyFromTreeModal
      :show="showCopyModal"
      :source-person="selectedPerson"
      :target-family-id="familyId"
      @close="handleCloseCopyModal"
      @copy="handleCopyPersons"
    />
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.modal-container {
  background: #ffffff;
  border-radius: 24px;
  width: 100%;
  max-width: 520px;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

/* Header */
.modal-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  border-bottom: 1px solid #e2e8f0;
}

.back-btn {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #ffffff;
  border-radius: 12px;
  color: #64748b;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.back-btn:hover {
  color: #334155;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
}

.header-content {
  flex: 1;
}

.header-content h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #1e293b;
}

.generation-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  padding: 4px 10px;
  background: #dbeafe;
  color: #1d4ed8;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
}

.progress-ring {
  position: relative;
  width: 48px;
  height: 48px;
}

.progress-ring svg {
  width: 100%;
  height: 100%;
}

.progress-ring span {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
}

/* Tabs */
.tabs-container {
  display: flex;
  gap: 4px;
  padding: 12px 24px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 16px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: #64748b;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tab-btn:hover {
  background: #e2e8f0;
  color: #334155;
}

.tab-btn.active {
  background: #ffffff;
  color: #1e293b;
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

/* Body */
.modal-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #475569;
}

.section-label svg {
  color: #94a3b8;
}

.optional-badge {
  margin-left: auto;
  padding: 2px 8px;
  background: #f1f5f9;
  color: #94a3b8;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 500;
}

/* Input Fields */
.input-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.input-field {
  position: relative;
}

.input-field label {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
}

.input-field input {
  width: 100%;
  padding: 14px 16px;
  padding-right: 40px;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  font-size: 15px;
  color: #1e293b;
  background: #ffffff;
  box-sizing: border-box;
}

.input-field input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.input-field input.filled {
  border-color: #10b981;
  background: #f0fdf4;
}

.input-field input::placeholder {
  color: #cbd5e1;
}

.field-check {
  position: absolute;
  right: 12px;
  bottom: 14px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #10b981;
  border-radius: 50%;
  color: white;
}

/* Gender Selector */
.gender-selector {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.gender-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px;
  border: 2px solid #e2e8f0;
  border-radius: 16px;
  background: #ffffff;
  cursor: pointer;
  position: relative;
}

.gender-option.male:hover {
  border-color: #60a5fa;
  background: #eff6ff;
}

.gender-option.female:hover {
  border-color: #f472b6;
  background: #fdf2f8;
}

.gender-option.male.selected {
  border-color: #3b82f6;
  background: #dbeafe;
}

.gender-option.female.selected {
  border-color: #ec4899;
  background: #fce7f3;
}

.gender-avatar {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #f1f5f9;
}

.gender-option.male .gender-avatar {
  color: #3b82f6;
}

.gender-option.female .gender-avatar {
  color: #ec4899;
}

.gender-option.male.selected .gender-avatar {
  background: #3b82f6;
  color: white;
}

.gender-option.female.selected .gender-avatar {
  background: #ec4899;
  color: white;
}

.gender-label {
  font-size: 14px;
  font-weight: 600;
  color: #475569;
}

.select-indicator {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

.gender-option.male .select-indicator {
  background: #3b82f6;
  color: white;
}

.gender-option.female .select-indicator {
  background: #ec4899;
  color: white;
}

/* Location Field */
.location-field input {
  width: 100%;
  padding: 14px 16px;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  font-size: 15px;
  color: #1e293b;
  background: #ffffff;
  box-sizing: border-box;
}

.location-field input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.location-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: #94a3b8;
}

/* Footer */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
}

.footer-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #94a3b8;
}

.save-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 28px;
  border: none;
  border-radius: 12px;
  background: #cbd5e1;
  color: #64748b;
  font-size: 15px;
  font-weight: 600;
  cursor: not-allowed;
}

.save-btn.ready {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4);
}

.save-btn.ready:hover {
  box-shadow: 0 6px 20px rgba(16, 185, 129, 0.5);
}

/* Transitions */
.modal-enter-active,
.modal-leave-active {
  transition: all 0.3s ease;
}

.modal-enter-active .modal-container,
.modal-leave-active .modal-container {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-container {
  transform: scale(0.9) translateY(20px);
  opacity: 0;
}

.modal-leave-to .modal-container {
  transform: scale(0.95);
  opacity: 0;
}

/* Link Body Styles */
.link-body {
  min-height: 300px;
}

.search-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.search-input-wrapper {
  position: relative;
}

.search-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}

.search-input {
  width: 100%;
  padding: 14px 16px 14px 44px;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  font-size: 15px;
  color: #1e293b;
  background: #ffffff;
  box-sizing: border-box;
}

.search-input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.search-results {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 240px;
  overflow-y: auto;
}

.search-result-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.search-result-item:hover {
  border-color: #3b82f6;
  background: #f8fafc;
}

.search-result-item.selected {
  border-color: #10b981;
  background: #f0fdf4;
}

.person-avatar {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 18px;
  font-weight: 600;
  color: white;
}

.person-avatar.male {
  background: linear-gradient(135deg, #3b82f6, #1d4ed8);
}

.person-avatar.female {
  background: linear-gradient(135deg, #ec4899, #be185d);
}

.person-avatar.unknown {
  background: linear-gradient(135deg, #94a3b8, #64748b);
}

.person-info {
  flex: 1;
  min-width: 0;
}

.person-name {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.person-details {
  display: flex;
  gap: 8px;
  font-size: 13px;
  color: #64748b;
}

.person-details span:not(:last-child)::after {
  content: '·';
  margin-left: 8px;
}

.person-bio {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 4px;
  line-height: 1.4;
}

/* Matched relatives indicator - highlights family connections */
.matched-relatives {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 4px 8px;
  background: linear-gradient(135deg, #dcfce7 0%, #d1fae5 100%);
  border-radius: 6px;
  font-size: 12px;
  color: #166534;
  font-weight: 500;
}

.matched-relatives svg {
  color: #16a34a;
  flex-shrink: 0;
}

.more-matches {
  padding: 2px 6px;
  background: #16a34a;
  color: white;
  border-radius: 10px;
  font-size: 10px;
  font-weight: 600;
}

/* Location match indicator */
.location-match {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 4px 8px;
  background: linear-gradient(135deg, #dbeafe 0%, #e0e7ff 100%);
  border-radius: 6px;
  font-size: 12px;
  color: #1e40af;
  font-weight: 500;
}

.location-match svg {
  color: #3b82f6;
  flex-shrink: 0;
}

/* Highlight result items with family matches */
.search-result-item.has-match {
  border-color: #86efac;
  background: #f0fdf4;
}

.view-tree-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f1f5f9;
  border-radius: 10px;
  color: #64748b;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.search-result-item:hover .view-tree-btn {
  background: #3b82f6;
  color: white;
}

.cancel-btn-footer {
  padding: 12px 24px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.cancel-btn-footer:hover {
  background: #f8fafc;
  color: #334155;
}

.check-icon {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #10b981;
  border-radius: 50%;
  color: white;
}

.no-results, .search-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 40px 20px;
  text-align: center;
  color: #94a3b8;
}

.no-results svg, .search-hint svg {
  opacity: 0.5;
}

.no-results p, .search-hint p {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
}

/* Dark mode */
:root.dark .modal-container {
  background: #1e293b;
}

:root.dark .modal-header {
  background: linear-gradient(135deg, #1e293b 0%, #334155 100%);
  border-color: #475569;
}

:root.dark .back-btn {
  background: #334155;
  color: #94a3b8;
}

:root.dark .back-btn:hover {
  color: #f1f5f9;
}

:root.dark .header-content h2 {
  color: #f1f5f9;
}

:root.dark .section-label {
  color: #cbd5e1;
}

:root.dark .input-field label {
  color: #94a3b8;
}

:root.dark .input-field input,
:root.dark .location-field input {
  background: #334155;
  border-color: #475569;
  color: #f1f5f9;
}

:root.dark .input-field input:focus,
:root.dark .location-field input:focus {
  border-color: #3b82f6;
}

:root.dark .input-field input.filled {
  background: #064e3b;
  border-color: #10b981;
}

:root.dark .gender-option {
  background: #334155;
  border-color: #475569;
}

:root.dark .gender-avatar {
  background: #475569;
}

:root.dark .gender-label {
  color: #cbd5e1;
}

:root.dark .modal-footer {
  background: #0f172a;
  border-color: #475569;
}

:root.dark .progress-ring circle:first-child {
  stroke: #475569;
}

:root.dark .tabs-container {
  background: #0f172a;
  border-color: #475569;
}

:root.dark .tab-btn {
  color: #94a3b8;
}

:root.dark .tab-btn:hover {
  background: #334155;
  color: #f1f5f9;
}

:root.dark .tab-btn.active {
  background: #334155;
  color: #f1f5f9;
}

:root.dark .search-input {
  background: #334155;
  border-color: #475569;
  color: #f1f5f9;
}

:root.dark .search-result-item {
  background: #334155;
  border-color: #475569;
}

:root.dark .search-result-item:hover {
  background: #475569;
  border-color: #3b82f6;
}

:root.dark .search-result-item.selected {
  background: #064e3b;
  border-color: #10b981;
}

:root.dark .person-name {
  color: #f1f5f9;
}

:root.dark .person-details {
  color: #94a3b8;
}

:root.dark .matched-relatives {
  background: linear-gradient(135deg, #064e3b 0%, #065f46 100%);
  color: #6ee7b7;
}

:root.dark .matched-relatives svg {
  color: #34d399;
}

:root.dark .location-match {
  background: linear-gradient(135deg, #1e3a5f 0%, #312e81 100%);
  color: #93c5fd;
}

:root.dark .location-match svg {
  color: #60a5fa;
}

:root.dark .search-result-item.has-match {
  border-color: #047857;
  background: #064e3b;
}

/* Responsive */
@media (max-width: 540px) {
  .modal-container {
    max-width: 100%;
    border-radius: 20px 20px 0 0;
    max-height: 90vh;
  }

  .input-group {
    grid-template-columns: 1fr;
  }

  .modal-footer {
    flex-direction: column;
    gap: 12px;
  }

  .save-btn {
    width: 100%;
    justify-content: center;
  }
}
</style>
