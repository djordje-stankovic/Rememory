<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { familyRepository } from '../../db/repositories/FamilyRepository'
import { personRepository } from '../../db/repositories/PersonRepository'
import type { Family, Person } from '../../types'
import { formatName } from '../../types'

const props = defineProps<{
  visible: boolean
  firstName: string
  lastName: string
  gender: 'male' | 'female'
  birthName: string
}>()

const emit = defineEmits<{
  (e: 'confirm', data: { firstName: string; lastName: string; gender: 'male' | 'female'; familyId: number | undefined; familyName: string }): void
  (e: 'back'): void
  (e: 'cancel'): void
}>()

// All families for searching
const allFamilies = ref<Family[]>([])
const allPersons = ref<Person[]>([])
const isSearching = ref(false)

// Selected/matched family
const matchedFamily = ref<Family | null>(null)
const selectedFamilyId = ref<number | undefined>(undefined)
const createNewFamily = ref(false)
const newFamilyName = ref('')

// Normalize string for comparison: lowercase + remove diacritics
function normalizeForSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
}

// Get family statistics
interface FamilyStats {
  memberCount: number
  sampleMembers: string[]
}

function getFamilyStats(familyId: number | undefined): FamilyStats {
  if (!familyId) return { memberCount: 0, sampleMembers: [] }
  const members = allPersons.value.filter(p => p.familyId === familyId)
  return {
    memberCount: members.length,
    sampleMembers: members
      .slice(0, 3)
      .map(p => formatName(p.firstName))
  }
}

// Search results based on birth name
const searchResults = computed(() => {
  if (!props.birthName) return []
  const query = normalizeForSearch(props.birthName)
  return allFamilies.value.filter(f => {
    const normalized = normalizeForSearch(f.name)
    return normalized.includes(query) || query.includes(normalized)
  }).slice(0, 5)
})

// Best match (exact or close)
const bestMatch = computed(() => {
  if (!props.birthName) return null
  const query = normalizeForSearch(props.birthName)
  return allFamilies.value.find(f => normalizeForSearch(f.name) === query) || null
})

// Load families on mount
onMounted(async () => {
  await loadData()
})

// Reload when becoming visible
watch(() => props.visible, async (visible) => {
  if (visible) {
    await loadData()
    // Auto-select best match if found
    if (bestMatch.value) {
      matchedFamily.value = bestMatch.value
      selectedFamilyId.value = bestMatch.value.id
      createNewFamily.value = false
    } else {
      // No match - default to creating new family
      matchedFamily.value = null
      selectedFamilyId.value = undefined
      createNewFamily.value = true
      newFamilyName.value = props.birthName
    }
  }
})

async function loadData() {
  isSearching.value = true
  try {
    const [families, persons] = await Promise.all([
      familyRepository.getAll(),
      personRepository.getAll()
    ])
    allFamilies.value = families
    allPersons.value = persons
  } finally {
    isSearching.value = false
  }
}

function selectFamily(family: Family) {
  matchedFamily.value = family
  selectedFamilyId.value = family.id
  createNewFamily.value = false
}

function selectCreateNew() {
  matchedFamily.value = null
  selectedFamilyId.value = undefined
  createNewFamily.value = true
  newFamilyName.value = props.birthName
}

const canConfirm = computed(() => {
  if (createNewFamily.value) {
    return newFamilyName.value.trim().length > 0
  }
  return selectedFamilyId.value !== undefined
})

function handleConfirm() {
  if (!canConfirm.value) return

  emit('confirm', {
    firstName: props.firstName,
    lastName: props.lastName,
    gender: props.gender,
    familyId: createNewFamily.value ? undefined : selectedFamilyId.value,
    familyName: createNewFamily.value ? newFamilyName.value.trim() : matchedFamily.value?.name || ''
  })
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (canConfirm.value) {
      handleConfirm()
    }
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="visible" class="family-form-overlay">
        <div class="family-form-card">
          <div class="family-form-header">
            <button @click="emit('back')" class="back-btn" title="Go back">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M19 12H5M12 19l-7-7 7-7"/>
              </svg>
            </button>
            <h3>Confirm Family</h3>
            <button @click="emit('cancel')" class="close-btn">&times;</button>
          </div>

          <!-- Person summary -->
          <div class="person-summary">
            <div class="person-avatar" :class="gender">
              {{ firstName.charAt(0) }}{{ lastName.charAt(0) }}
            </div>
            <div class="person-info">
              <div class="person-name">{{ firstName }} {{ lastName }}</div>
              <div class="person-details">{{ gender === 'male' ? 'Male' : 'Female' }}</div>
            </div>
          </div>

          <div class="family-section">
            <div class="section-label">
              <span>Birth Family</span>
              <span v-if="isSearching" class="searching">Searching...</span>
            </div>

            <!-- Best match found -->
            <div v-if="bestMatch && !createNewFamily" class="match-found">
              <div class="match-card selected" @click="selectFamily(bestMatch)">
                <div class="match-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 6L9 17l-5-5"/>
                  </svg>
                </div>
                <div class="match-info">
                  <div class="match-name">{{ formatName(bestMatch.name) }}</div>
                  <div class="match-details">
                    <span class="member-count">{{ getFamilyStats(bestMatch.id).memberCount }} members</span>
                    <span v-if="bestMatch.birthPlace" class="origin">{{ bestMatch.birthPlace }}</span>
                  </div>
                  <div v-if="getFamilyStats(bestMatch.id).sampleMembers.length > 0" class="sample-members">
                    {{ getFamilyStats(bestMatch.id).sampleMembers.join(', ') }}
                  </div>
                </div>
              </div>
            </div>

            <!-- Other matches -->
            <div v-if="searchResults.length > 1 || (searchResults.length > 0 && !bestMatch)" class="other-matches">
              <div class="other-label">Other families:</div>
              <div
                v-for="family in searchResults.filter(f => f.id !== bestMatch?.id)"
                :key="family.id"
                class="match-card"
                :class="{ selected: selectedFamilyId === family.id }"
                @click="selectFamily(family)"
              >
                <div class="match-info">
                  <div class="match-name">{{ formatName(family.name) }}</div>
                  <div class="match-details">
                    <span class="member-count">{{ getFamilyStats(family.id).memberCount }} members</span>
                    <span v-if="family.birthPlace" class="origin">{{ family.birthPlace }}</span>
                  </div>
                  <div v-if="getFamilyStats(family.id).sampleMembers.length > 0" class="sample-members">
                    {{ getFamilyStats(family.id).sampleMembers.join(', ') }}
                  </div>
                </div>
              </div>
            </div>

            <!-- Create new option -->
            <div
              class="match-card create-new"
              :class="{ selected: createNewFamily }"
              @click="selectCreateNew"
            >
              <div class="match-icon new">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 5v14M5 12h14"/>
                </svg>
              </div>
              <div class="match-info">
                <div class="match-name">Create new family</div>
                <div v-if="!bestMatch" class="match-hint">No existing "{{ birthName }}" family</div>
              </div>
            </div>

            <!-- New family name input -->
            <div v-if="createNewFamily" class="new-family-input">
              <input
                v-model="newFamilyName"
                type="text"
                placeholder="Family name"
                @keydown="handleKeydown"
                autofocus
              />
            </div>
          </div>

          <div class="family-form-footer">
            <button @click="emit('back')" class="btn-back">Back</button>
            <button @click="handleConfirm" :disabled="!canConfirm" class="btn-confirm">
              Add to Tree
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.family-form-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.family-form-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  width: 380px;
  max-width: 90vw;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.family-form-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-color);
}

.family-form-header h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  flex: 1;
}

.back-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
}

.back-btn:hover {
  background: var(--bg-tertiary);
  color: var(--text-primary);
}

.close-btn {
  background: none;
  border: none;
  font-size: 20px;
  color: var(--text-muted);
  cursor: pointer;
  line-height: 1;
  padding: 0;
}

.close-btn:hover {
  color: var(--text-primary);
}

.person-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: var(--bg-tertiary);
  border-bottom: 1px solid var(--border-color);
}

.person-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: white;
}

.person-avatar.male {
  background: linear-gradient(135deg, #3b82f6, #1d4ed8);
}

.person-avatar.female {
  background: linear-gradient(135deg, #ec4899, #be185d);
}

.person-info {
  flex: 1;
}

.person-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.person-details {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}

.family-section {
  padding: 16px;
}

.section-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 12px;
}

.searching {
  font-weight: 400;
  text-transform: none;
  color: var(--text-muted);
}

.match-found {
  margin-bottom: 12px;
}

.match-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
  margin-bottom: 8px;
}

.match-card:hover {
  border-color: var(--accent-bg);
  background: var(--bg-tertiary);
}

.match-card.selected {
  border-color: var(--accent-bg);
  background: rgba(99, 102, 241, 0.1);
}

.match-card.selected .match-icon {
  color: var(--accent-bg);
}

.match-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--bg-tertiary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  flex-shrink: 0;
}

.match-icon.new {
  background: rgba(34, 197, 94, 0.1);
  color: rgb(34, 197, 94);
}

.match-info {
  flex: 1;
  min-width: 0;
}

.match-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
}

.match-hint {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}

.match-details {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 3px;
  font-size: 11px;
}

.member-count {
  color: var(--text-secondary);
  font-weight: 500;
}

.origin {
  color: var(--text-muted);
  padding-left: 8px;
  border-left: 1px solid var(--border-color);
}

.sample-members {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
  font-style: italic;
}

.other-matches {
  margin-bottom: 12px;
}

.other-label {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.create-new {
  border-style: dashed;
}

.new-family-input {
  margin-top: 12px;
}

.new-family-input input {
  width: 100%;
  padding: 10px 12px;
  font-size: 14px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-primary);
  color: var(--text-primary);
  outline: none;
}

.new-family-input input:focus {
  border-color: var(--accent-bg);
  box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.15);
}

.family-form-footer {
  display: flex;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-primary);
}

.btn-back, .btn-confirm {
  flex: 1;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 500;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-back {
  border: 1px solid var(--border-color);
  background: transparent;
  color: var(--text-secondary);
}

.btn-back:hover {
  background: var(--bg-tertiary);
  color: var(--text-primary);
}

.btn-confirm {
  border: none;
  background: var(--accent-bg);
  color: white;
}

.btn-confirm:hover:not(:disabled) {
  opacity: 0.9;
}

.btn-confirm:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Animations */
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.15s ease;
}

.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
