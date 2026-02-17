<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { Person, Relationship } from '../../types'
import { getDisplayName } from '../../types'

const props = defineProps<{
  show: boolean
  newPerson: Person | null
  newPersonId: number | null
  availablePersons: Person[]  // All persons on the tree that can be linked
  relationships: Relationship[]  // All relationships for smart sorting
}>()

const emit = defineEmits<{
  'close': []
  'link': [targetPersonIds: number[], relationshipType: 'parent' | 'child' | 'spouse']
  'cancel-and-delete': []
}>()

// Selected relationship type
const selectedRelationType = ref<'parent' | 'child' | 'spouse'>('spouse')

// Selected persons to link with (multi-select)
const selectedPersonIds = ref<Set<number>>(new Set())

// Show cancel warning
const showCancelWarning = ref(false)

// Build relationship maps for smart sorting
const relationshipMaps = computed(() => {
  const spouseMap = new Map<number, number>() // personId -> spouseId
  const parentCount = new Map<number, number>() // personId -> number of parents
  const childCount = new Map<number, number>() // personId -> number of children

  for (const rel of props.relationships) {
    if (rel.type === 'spouse') {
      spouseMap.set(rel.personId1, rel.personId2)
      spouseMap.set(rel.personId2, rel.personId1)
    } else if (rel.type === 'parent') {
      // personId1 is parent of personId2
      // So personId2 has a parent, and personId1 has a child
      parentCount.set(rel.personId2, (parentCount.get(rel.personId2) || 0) + 1)
      childCount.set(rel.personId1, (childCount.get(rel.personId1) || 0) + 1)
    } else if (rel.type === 'child') {
      // personId1 is child of personId2
      // So personId1 has a parent, and personId2 has a child
      parentCount.set(rel.personId1, (parentCount.get(rel.personId1) || 0) + 1)
      childCount.set(rel.personId2, (childCount.get(rel.personId2) || 0) + 1)
    }
  }

  return { spouseMap, parentCount, childCount }
})

// Determine the best default relationship type based on available candidates
watch(() => props.show, (show) => {
  if (show) {
    // Smart default: pick first available relationship type with candidates
    // Priority: spouse > child > parent
    if (hasSpouseCandidates.value) {
      selectedRelationType.value = 'spouse'
    } else if (hasChildCandidates.value) {
      selectedRelationType.value = 'child'
    } else if (hasParentCandidates.value) {
      selectedRelationType.value = 'parent'
    } else {
      selectedRelationType.value = 'spouse' // Default even if no candidates
    }
    selectedPersonIds.value = new Set()
    showCancelWarning.value = false
  }
})

// Reset selection when relationship type changes
watch(selectedRelationType, () => {
  selectedPersonIds.value = new Set()
})

// Smart filter and sort persons based on relationship type
const filteredPersons = computed(() => {
  const persons = props.availablePersons.filter(p => p.id !== props.newPersonId)

  // If no persons available, return empty
  if (persons.length === 0) return []
  const newPerson = props.newPerson
  const newGen = newPerson?.treeGeneration ?? 0
  const newGender = newPerson?.gender
  const newLastName = newPerson?.lastName?.toLowerCase() || ''
  const { spouseMap, parentCount, childCount } = relationshipMaps.value

  // Show all persons for every relationship type
  // Don't filter by treeGeneration since it can be undefined or inconsistent
  // Instead, sort by relevance (generation-based scoring below)
  let filtered = persons

  if (selectedRelationType.value === 'spouse') {
    // Only soft-filter: prefer opposite gender, but show everyone
    filtered = persons.filter(p => {
      const oppositeGender = !newGender || !p.gender || newGender !== p.gender
      return oppositeGender
    })
    // If strict filter yields nothing, show all
    if (filtered.length === 0) filtered = persons
  }

  // Score function - lower score = higher priority (shown first)
  const getScore = (person: Person): number => {
    const personGen = person.treeGeneration ?? 0
    const genDiff = personGen - newGen
    const personLastName = person.lastName?.toLowerCase() || ''
    let score = 0

    // PRIORITY: Same last name gets significant bonus (shown first)
    if (newLastName && personLastName === newLastName) {
      score -= 1000 // Big bonus for matching last name
    }

    if (selectedRelationType.value === 'spouse') {
      // For spouse (already filtered to same generation + opposite gender):
      // Prefer without existing spouse
      if (person.id && spouseMap.has(person.id)) {
        score += 200 // Already has spouse - much lower priority
      }
    } else if (selectedRelationType.value === 'parent') {
      // New person is PARENT of the selected person
      // Persons are already strictly filtered to lower generations

      // Prefer people with fewer parents
      const numParents = person.id ? (parentCount.get(person.id) || 0) : 0
      if (numParents >= 2) {
        score += 300 // Already has 2 parents - very low priority
      } else if (numParents === 1) {
        score += 30 // Has one parent - medium priority
      }
      // 0 parents = score 0 - highest priority
    } else if (selectedRelationType.value === 'child') {
      // New person is CHILD of the selected person
      // Persons are already strictly filtered to higher generations

      // Slightly prefer people with fewer children (less crowded family)
      const numChildren = person.id ? (childCount.get(person.id) || 0) : 0
      score += numChildren * 10 // Small penalty per existing child
    }

    return score
  }

  // Sort by score (lower = better = first)
  return [...filtered].sort((a, b) => {
    const scoreA = getScore(a)
    const scoreB = getScore(b)
    if (scoreA !== scoreB) return scoreA - scoreB
    // Tie-breaker: alphabetical by name
    return getDisplayName(a).localeCompare(getDisplayName(b))
  })
})

// Always show all relationship type buttons as long as there are other persons
// Don't restrict by treeGeneration - it can be undefined or inconsistent
const hasOtherPersons = computed(() =>
  props.availablePersons.some(p => p.id !== props.newPersonId)
)
const hasSpouseCandidates = computed(() => hasOtherPersons.value)
const hasParentCandidates = computed(() => hasOtherPersons.value)
const hasChildCandidates = computed(() => hasOtherPersons.value)

// Get hint text for why a person is a good match
function getPersonHint(person: Person): string | null {
  const { spouseMap, parentCount, childCount } = relationshipMaps.value
  const newLastName = props.newPerson?.lastName?.toLowerCase() || ''
  const personLastName = person.lastName?.toLowerCase() || ''
  const isSameLastName = newLastName && personLastName === newLastName

  if (selectedRelationType.value === 'spouse') {
    if (person.id && !spouseMap.has(person.id)) {
      return 'Nema supružnika'
    }
  } else if (selectedRelationType.value === 'parent') {
    const numParents = person.id ? (parentCount.get(person.id) || 0) : 0
    if (isSameLastName && numParents === 0) {
      return 'Isto prezime · Nema roditelje'
    } else if (isSameLastName) {
      return 'Isto prezime'
    } else if (numParents === 0) {
      return 'Nema roditelje'
    } else if (numParents === 1) {
      return 'Ima jednog roditelja'
    }
  } else if (selectedRelationType.value === 'child') {
    const numChildren = person.id ? (childCount.get(person.id) || 0) : 0
    if (isSameLastName && numChildren === 0) {
      return 'Isto prezime · Nema dece'
    } else if (isSameLastName) {
      return 'Isto prezime'
    } else if (numChildren === 0) {
      return 'Nema dece'
    }
  }

  // For spouse with same last name
  if (selectedRelationType.value === 'spouse' && isSameLastName) {
    return 'Isto prezime'
  }

  return null
}

// Relationship type labels
const relationTypeLabels = {
  parent: 'Roditelj od',
  child: 'Dete od',
  spouse: 'Supružnik od'
}

const relationTypeDescriptions = {
  parent: 'Nova osoba je RODITELJ izabrane osobe',
  child: 'Nova osoba je DETE izabrane osobe',
  spouse: 'Nova osoba je SUPRUŽNIK izabrane osobe'
}

// Toggle person selection (multi-select)
function togglePersonSelection(personId: number) {
  const newSet = new Set(selectedPersonIds.value)
  if (newSet.has(personId)) {
    newSet.delete(personId)
  } else {
    newSet.add(personId)
  }
  selectedPersonIds.value = newSet
}

// Handle link button
function handleLink() {
  if (selectedPersonIds.value.size === 0) return
  emit('link', Array.from(selectedPersonIds.value), selectedRelationType.value)
}

// Handle cancel - show warning first
function handleCancel() {
  showCancelWarning.value = true
}

// Confirm cancel and delete
function confirmCancelAndDelete() {
  emit('cancel-and-delete')
}

// Go back from warning
function goBackFromWarning() {
  showCancelWarning.value = false
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="modal-backdrop">
        <div class="modal-container">
          <!-- Warning overlay -->
          <Transition name="fade">
            <div v-if="showCancelWarning" class="warning-overlay">
              <div class="warning-content">
                <div class="warning-icon">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/>
                    <line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                </div>
                <h3>Obrisati osobu?</h3>
                <p>
                  Osoba <strong v-if="newPerson">{{ newPerson.firstName }} {{ newPerson.lastName }}</strong>
                  nije povezana ni sa kim na stablu i biće obrisana.
                </p>
                <div class="warning-actions">
                  <button class="back-btn" @click="goBackFromWarning">
                    Nazad
                  </button>
                  <button class="delete-btn" @click="confirmCancelAndDelete">
                    Obriši osobu
                  </button>
                </div>
              </div>
            </div>
          </Transition>

          <!-- Header -->
          <div class="modal-header">
            <div class="header-icon required">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
            </div>
            <div class="header-content">
              <h2>Poveži novu osobu</h2>
              <p class="header-subtitle">Moraš povezati osobu sa nekim na stablu</p>
            </div>
          </div>

          <!-- New person info -->
          <div v-if="newPerson" class="new-person-info">
            <div class="person-avatar" :class="newPerson.gender || 'unknown'">
              {{ newPerson.firstName?.charAt(0) || '?' }}
            </div>
            <div class="person-details">
              <div class="person-name">{{ getDisplayName(newPerson) }}</div>
              <div class="person-meta">Nova osoba</div>
            </div>
          </div>

          <!-- Relationship type selector -->
          <div class="relation-type-section">
            <div class="section-label">Tip veze</div>
            <div class="relation-type-buttons">
              <!-- Only show buttons for relation types that have candidates -->
              <button
                v-if="hasSpouseCandidates"
                class="relation-type-btn"
                :class="{ active: selectedRelationType === 'spouse' }"
                @click="selectedRelationType = 'spouse'"
              >
                {{ relationTypeLabels.spouse }}
              </button>
              <button
                v-if="hasChildCandidates"
                class="relation-type-btn"
                :class="{ active: selectedRelationType === 'child' }"
                @click="selectedRelationType = 'child'"
              >
                {{ relationTypeLabels.child }}
              </button>
              <button
                v-if="hasParentCandidates"
                class="relation-type-btn"
                :class="{ active: selectedRelationType === 'parent' }"
                @click="selectedRelationType = 'parent'"
              >
                {{ relationTypeLabels.parent }}
              </button>
            </div>
            <div class="relation-description">
              {{ relationTypeDescriptions[selectedRelationType] }}
            </div>
          </div>

          <!-- Person selector -->
          <div class="person-selector-section">
            <div class="section-label">Izaberi osobe (možeš izabrati više)</div>
            <div class="persons-list" v-if="filteredPersons.length > 0">
              <button
                v-for="person in filteredPersons"
                :key="person.id"
                class="person-item"
                :class="{ selected: selectedPersonIds.has(person.id!) }"
                @click="togglePersonSelection(person.id!)"
              >
                <div class="person-avatar small" :class="person.gender || 'unknown'">
                  {{ person.firstName?.charAt(0) || '?' }}
                </div>
                <div class="person-info">
                  <div class="person-name">{{ getDisplayName(person) }}</div>
                  <div class="person-hint" v-if="getPersonHint(person)">
                    {{ getPersonHint(person) }}
                  </div>
                </div>
                <div class="check-indicator" :class="{ checked: selectedPersonIds.has(person.id!) }">
                  <svg v-if="selectedPersonIds.has(person.id!)" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
              </button>
            </div>
            <div v-else class="no-persons">
              <p>Nema osoba na stablu za povezivanje.</p>
            </div>
          </div>

          <!-- Footer -->
          <div class="modal-footer">
            <div v-if="selectedPersonIds.size > 0" class="footer-info">
              <strong>{{ selectedPersonIds.size }}</strong> {{ selectedPersonIds.size === 1 ? 'osoba izabrana' : 'osobe izabrane' }}
            </div>
            <div v-else class="footer-warning">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span>Ako ne povežeš osobu, biće obrisana</span>
            </div>
            <div class="footer-actions">
              <button class="cancel-btn" @click="handleCancel">
                Odustani
              </button>
              <button
                class="link-btn"
                :disabled="selectedPersonIds.size === 0"
                @click="handleLink"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                </svg>
                Poveži
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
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
  z-index: 10000;
  padding: 20px;
}

.modal-container {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 500px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
  overflow: hidden;
  position: relative;
}

/* Warning overlay */
.warning-overlay {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.98);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  border-radius: 20px;
}

.warning-content {
  text-align: center;
  padding: 40px;
}

.warning-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fef3c7;
  border-radius: 50%;
  color: #d97706;
}

.warning-content h3 {
  margin: 0 0 12px;
  font-size: 20px;
  font-weight: 600;
  color: #1e293b;
}

.warning-content p {
  margin: 0 0 24px;
  font-size: 15px;
  color: #64748b;
  line-height: 1.5;
}

.warning-content p strong {
  color: #1e293b;
}

.warning-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.warning-actions .back-btn {
  padding: 12px 24px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.warning-actions .delete-btn {
  padding: 12px 24px;
  border: none;
  background: #dc2626;
  color: #ffffff;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

/* Header */
.modal-header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px 24px;
  background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
  border-bottom: 1px solid #fcd34d;
}

.header-icon {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f59e0b;
  border-radius: 12px;
  color: white;
  flex-shrink: 0;
}

.header-content {
  flex: 1;
}

.header-content h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #92400e;
}

.header-subtitle {
  margin: 4px 0 0;
  font-size: 14px;
  color: #b45309;
}

/* New person info */
.new-person-info {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 24px;
  background: #f0fdf4;
  border-bottom: 1px solid #bbf7d0;
}

.person-avatar {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 20px;
  font-weight: 600;
  color: white;
  flex-shrink: 0;
}

.person-avatar.small {
  width: 36px;
  height: 36px;
  font-size: 14px;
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

.person-details {
  flex: 1;
}

.person-name {
  font-size: 16px;
  font-weight: 600;
  color: #166534;
}

.person-meta {
  font-size: 13px;
  color: #15803d;
}

/* Relation type section */
.relation-type-section {
  padding: 16px 24px;
  border-bottom: 1px solid #e2e8f0;
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 10px;
}

.relation-type-buttons {
  display: flex;
  gap: 8px;
}

.relation-type-btn {
  flex: 1;
  padding: 10px 12px;
  border: 2px solid #e2e8f0;
  background: #ffffff;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s ease;
}

.relation-type-btn:hover {
  border-color: #3b82f6;
  color: #3b82f6;
}

.relation-type-btn.active {
  border-color: #3b82f6;
  background: #dbeafe;
  color: #1d4ed8;
}

.relation-description {
  margin-top: 10px;
  font-size: 12px;
  color: #94a3b8;
  font-style: italic;
}

/* Person selector section */
.person-selector-section {
  padding: 16px 24px;
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.persons-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 200px;
}

.person-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 2px solid #e2e8f0;
  background: #ffffff;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
  text-align: left;
  width: 100%;
}

.person-item:hover {
  border-color: #3b82f6;
  background: #f8fafc;
}

.person-item.selected {
  border-color: #10b981;
  background: #f0fdf4;
}

.person-item .person-info {
  flex: 1;
}

.person-item .person-name {
  font-size: 14px;
  font-weight: 500;
  color: #1e293b;
}

.person-item .person-hint {
  font-size: 11px;
  color: #10b981;
  margin-top: 2px;
}

.check-indicator {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #e2e8f0;
  border-radius: 50%;
  color: transparent;
  flex-shrink: 0;
}

.check-indicator.checked {
  background: #10b981;
  color: white;
}

.no-persons {
  padding: 30px;
  text-align: center;
  color: #94a3b8;
}

/* Footer */
.modal-footer {
  padding: 16px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
}

.footer-info {
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #f0fdf4;
  border-radius: 8px;
  font-size: 13px;
  color: #166534;
}

.footer-info strong {
  color: #15803d;
}

.footer-warning {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #fef3c7;
  border-radius: 8px;
  font-size: 13px;
  color: #92400e;
}

.footer-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
}

.cancel-btn {
  padding: 10px 20px;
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

.link-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border: none;
  background: linear-gradient(135deg, #10b981, #059669);
  color: white;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.link-btn:hover:not(:disabled) {
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
}

.link-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Dark mode */
:root.dark .modal-container {
  background: #1e293b;
}

:root.dark .warning-overlay {
  background: rgba(30, 41, 59, 0.98);
}

:root.dark .warning-icon {
  background: #78350f;
  color: #fbbf24;
}

:root.dark .warning-content h3 {
  color: #f1f5f9;
}

:root.dark .warning-content p {
  color: #94a3b8;
}

:root.dark .warning-content p strong {
  color: #f1f5f9;
}

:root.dark .warning-actions .back-btn {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

:root.dark .modal-header {
  background: linear-gradient(135deg, #78350f 0%, #92400e 100%);
  border-color: #a16207;
}

:root.dark .header-content h2 {
  color: #fef3c7;
}

:root.dark .header-subtitle {
  color: #fcd34d;
}

:root.dark .new-person-info {
  background: #064e3b;
  border-color: #065f46;
}

:root.dark .person-name {
  color: #6ee7b7;
}

:root.dark .person-meta {
  color: #a7f3d0;
}

:root.dark .relation-type-section {
  border-color: #475569;
}

:root.dark .section-label {
  color: #94a3b8;
}

:root.dark .relation-type-btn {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

:root.dark .relation-type-btn:hover {
  border-color: #60a5fa;
  color: #60a5fa;
}

:root.dark .relation-type-btn.active {
  background: #1e3a5f;
  border-color: #3b82f6;
  color: #93c5fd;
}

:root.dark .person-item {
  background: #334155;
  border-color: #475569;
}

:root.dark .person-item:hover {
  background: #475569;
  border-color: #60a5fa;
}

:root.dark .person-item.selected {
  background: #064e3b;
  border-color: #10b981;
}

:root.dark .person-item .person-name {
  color: #f1f5f9;
}

:root.dark .person-item .person-hint {
  color: #34d399;
}

:root.dark .check-indicator {
  background: #475569;
}

:root.dark .modal-footer {
  background: #0f172a;
  border-color: #475569;
}

:root.dark .footer-info {
  background: #064e3b;
  color: #6ee7b7;
}

:root.dark .footer-info strong {
  color: #34d399;
}

:root.dark .footer-warning {
  background: #78350f;
  color: #fcd34d;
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
</style>
