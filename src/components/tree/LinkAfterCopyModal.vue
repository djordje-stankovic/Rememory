<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'

const props = defineProps<{
  show: boolean
  copiedPerson: Person | null  // The main person that was copied (source)
  newPersonId: number | null   // The new ID of the copied person in user's tree
  connectionType: 'parent' | 'child' | 'spouse'  // What relation the copied person is
  candidatePersons: Person[]   // Persons to show as potential connections
  generation: number           // Target generation where person was added
}>()

const emit = defineEmits<{
  'close': []
  'link': [selectedPersonIds: number[], relationshipType: 'parent' | 'child' | 'spouse']
}>()

// Selected persons for linking
const selectedIds = ref<Set<number>>(new Set())

// Reset selection when modal opens
watch(() => props.show, (show) => {
  if (show) {
    selectedIds.value = new Set()
  }
})

// Toggle person selection
function toggleSelection(personId: number) {
  const newSet = new Set(selectedIds.value)
  if (newSet.has(personId)) {
    newSet.delete(personId)
  } else {
    newSet.add(personId)
  }
  selectedIds.value = newSet
}

// Select all candidates
function selectAll() {
  selectedIds.value = new Set(props.candidatePersons.map(p => p.id!).filter(id => id !== undefined))
}

// Deselect all
function deselectAll() {
  selectedIds.value = new Set()
}

// Determine relationship type based on what was copied
// If copied person is a PARENT (e.g., grandpa), then candidates are their CHILDREN
// If copied person is a CHILD, then candidates are their PARENTS
const relationshipLabel = computed(() => {
  switch (props.connectionType) {
    case 'parent':
      return 'deca' // The copied parent's children (people one generation below)
    case 'child':
      return 'roditelji' // The copied child's parents (people one generation above)
    case 'spouse':
      return 'supružnik'
    default:
      return 'srodnici'
  }
})

const instructionText = computed(() => {
  const personName = props.copiedPerson ? getDisplayName(props.copiedPerson) : 'kopirane osobe'

  switch (props.connectionType) {
    case 'parent':
      // We added a parent/ancestor, candidates are their children
      return `Izaberi decu za ${personName}`
    case 'child':
      // We added a child/descendant, candidates are their parents
      return `Izaberi roditelje za ${personName}`
    case 'spouse':
      return `Izaberi supružnika za ${personName}`
    default:
      return `Poveži ${personName} sa osobama na stablu`
  }
})

// The actual relationship to create
// If we copied a PARENT, and candidates are children, we create parent->child relationship
// If we copied a CHILD, and candidates are siblings, we need to find common parent
const relationshipToCreate = computed(() => {
  // When we copy a parent, the candidates are at child level
  // So newPerson (parent) should be parent OF candidates (children)
  // That means: newPersonId is PARENT of selectedId -> relationship type 'parent' where newPerson is personId1

  // When we copy a child, candidates are siblings
  // We don't create sibling relationships directly - they share parents
  // But for simplicity, we can still create appropriate links

  return props.connectionType
})

// Handle link button click
function handleLink() {
  if (selectedIds.value.size === 0) return

  emit('link', Array.from(selectedIds.value), relationshipToCreate.value)
}

// Handle skip/close
function handleSkip() {
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="modal-backdrop" @click.self="handleSkip">
        <div class="modal-container">
          <!-- Header -->
          <div class="modal-header">
            <div class="header-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
            </div>
            <div class="header-content">
              <h2>Poveži sa stablom</h2>
              <p class="header-subtitle">{{ instructionText }}</p>
            </div>
            <button class="close-btn" @click="handleSkip">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>

          <!-- Copied person info -->
          <div v-if="copiedPerson" class="copied-person-info">
            <div class="person-avatar" :class="copiedPerson.gender || 'unknown'">
              {{ copiedPerson.firstName?.charAt(0) || '?' }}
            </div>
            <div class="person-details">
              <div class="person-name">{{ getDisplayName(copiedPerson) }}</div>
              <div class="person-role">
                <span v-if="connectionType === 'parent'">Dodat/a kao predak</span>
                <span v-else-if="connectionType === 'child'">Dodat/a kao potomak</span>
                <span v-else>Dodat/a na stablo</span>
              </div>
            </div>
          </div>

          <!-- Candidates list -->
          <div class="candidates-section">
            <div class="section-header">
              <span class="section-title">
                Izaberi {{ relationshipLabel }} za povezivanje
              </span>
              <div class="selection-actions" v-if="candidatePersons.length > 1">
                <button class="action-link" @click="selectAll">Sve</button>
                <span class="action-divider">|</span>
                <button class="action-link" @click="deselectAll">Ništa</button>
              </div>
            </div>

            <div v-if="candidatePersons.length > 0" class="candidates-list">
              <button
                v-for="person in candidatePersons"
                :key="person.id"
                class="candidate-item"
                :class="{ selected: selectedIds.has(person.id!) }"
                @click="toggleSelection(person.id!)"
              >
                <div class="candidate-avatar" :class="person.gender || 'unknown'">
                  {{ person.firstName?.charAt(0) || '?' }}
                </div>
                <div class="candidate-info">
                  <div class="candidate-name">{{ getDisplayName(person) }}</div>
                  <div class="candidate-meta" v-if="person.birthDate || person.birthPlace">
                    <span v-if="person.birthDate">{{ person.birthDate.substring(0, 4) }}</span>
                    <span v-if="person.birthPlace">{{ person.birthPlace }}</span>
                  </div>
                </div>
                <div class="check-indicator">
                  <svg v-if="selectedIds.has(person.id!)" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
              </button>
            </div>

            <div v-else class="no-candidates">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <p>Nema osoba za povezivanje na ovom nivou stabla.</p>
              <p class="hint">Možeš kasnije povezati ručno koristeći alat za povezivanje.</p>
            </div>
          </div>

          <!-- Footer -->
          <div class="modal-footer">
            <div class="selection-count" v-if="candidatePersons.length > 0">
              <strong>{{ selectedIds.size }}</strong> izabrano
            </div>
            <div class="footer-actions">
              <button class="skip-btn" @click="handleSkip">
                {{ candidatePersons.length > 0 ? 'Preskoči' : 'Zatvori' }}
              </button>
              <button
                v-if="candidatePersons.length > 0"
                class="link-btn"
                :disabled="selectedIds.size === 0"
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
  background: rgba(0, 0, 0, 0.7);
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
  max-width: 480px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

/* Header */
.modal-header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px 24px;
  background: linear-gradient(135deg, #dbeafe 0%, #e0e7ff 100%);
  border-bottom: 1px solid #bfdbfe;
}

.header-icon {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #3b82f6;
  border-radius: 12px;
  color: white;
  flex-shrink: 0;
}

.header-content {
  flex: 1;
  min-width: 0;
}

.header-content h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #1e3a8a;
}

.header-subtitle {
  margin: 4px 0 0;
  font-size: 14px;
  color: #3b82f6;
}

.close-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: rgba(255, 255, 255, 0.8);
  border-radius: 10px;
  color: #64748b;
  cursor: pointer;
  flex-shrink: 0;
}

.close-btn:hover {
  background: #ffffff;
  color: #334155;
}

/* Copied person info */
.copied-person-info {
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
  min-width: 0;
}

.person-name {
  font-size: 16px;
  font-weight: 600;
  color: #166534;
}

.person-role {
  font-size: 13px;
  color: #15803d;
  margin-top: 2px;
}

/* Candidates section */
.candidates-section {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 16px 24px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: #475569;
}

.selection-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.action-link {
  padding: 0;
  border: none;
  background: none;
  color: #3b82f6;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.action-link:hover {
  text-decoration: underline;
}

.action-divider {
  color: #cbd5e1;
}

.candidates-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.candidate-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  background: #ffffff;
  cursor: pointer;
  transition: all 0.2s ease;
  text-align: left;
  width: 100%;
}

.candidate-item:hover {
  border-color: #3b82f6;
  background: #f8fafc;
}

.candidate-item.selected {
  border-color: #10b981;
  background: #f0fdf4;
}

.candidate-avatar {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 16px;
  font-weight: 600;
  color: white;
  flex-shrink: 0;
}

.candidate-avatar.male {
  background: linear-gradient(135deg, #60a5fa, #3b82f6);
}

.candidate-avatar.female {
  background: linear-gradient(135deg, #f472b6, #ec4899);
}

.candidate-avatar.unknown {
  background: linear-gradient(135deg, #94a3b8, #64748b);
}

.candidate-info {
  flex: 1;
  min-width: 0;
}

.candidate-name {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
}

.candidate-meta {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}

.candidate-meta span:not(:last-child)::after {
  content: '·';
  margin-left: 8px;
}

.check-indicator {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  flex-shrink: 0;
  background: #e2e8f0;
  color: transparent;
}

.candidate-item.selected .check-indicator {
  background: #10b981;
  color: white;
}

/* No candidates */
.no-candidates {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 40px 20px;
  text-align: center;
  color: #94a3b8;
}

.no-candidates svg {
  opacity: 0.5;
}

.no-candidates p {
  margin: 0;
  font-size: 14px;
}

.no-candidates .hint {
  font-size: 12px;
  color: #cbd5e1;
}

/* Footer */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
}

.selection-count {
  font-size: 14px;
  color: #64748b;
}

.selection-count strong {
  color: #1e293b;
}

.footer-actions {
  display: flex;
  gap: 10px;
}

.skip-btn {
  padding: 10px 20px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.skip-btn:hover {
  background: #f8fafc;
  color: #334155;
}

.link-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border: none;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: white;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.link-btn:hover:not(:disabled) {
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4);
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

:root.dark .modal-header {
  background: linear-gradient(135deg, #1e3a5f 0%, #312e81 100%);
  border-color: #475569;
}

:root.dark .header-content h2 {
  color: #bfdbfe;
}

:root.dark .header-subtitle {
  color: #93c5fd;
}

:root.dark .close-btn {
  background: rgba(30, 41, 59, 0.8);
  color: #94a3b8;
}

:root.dark .close-btn:hover {
  background: #334155;
  color: #f1f5f9;
}

:root.dark .copied-person-info {
  background: #064e3b;
  border-color: #065f46;
}

:root.dark .person-name {
  color: #6ee7b7;
}

:root.dark .person-role {
  color: #a7f3d0;
}

:root.dark .section-title {
  color: #cbd5e1;
}

:root.dark .candidate-item {
  background: #334155;
  border-color: #475569;
}

:root.dark .candidate-item:hover {
  background: #475569;
  border-color: #60a5fa;
}

:root.dark .candidate-item.selected {
  background: #064e3b;
  border-color: #10b981;
}

:root.dark .candidate-name {
  color: #f1f5f9;
}

:root.dark .candidate-meta {
  color: #94a3b8;
}

:root.dark .check-indicator {
  background: #475569;
}

:root.dark .modal-footer {
  background: #0f172a;
  border-color: #475569;
}

:root.dark .selection-count {
  color: #94a3b8;
}

:root.dark .selection-count strong {
  color: #f1f5f9;
}

:root.dark .skip-btn {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

:root.dark .skip-btn:hover {
  background: #475569;
  color: #f1f5f9;
}
</style>
