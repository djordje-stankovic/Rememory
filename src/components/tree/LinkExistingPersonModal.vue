<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import { useFamilyTree } from '../../composables/useFamilyTree'

type RelationType = 'parent' | 'child' | 'spouse'

const props = defineProps<{
  show: boolean
  relationType: RelationType
  relativeTo: Person | null  // The person we're adding a relative TO
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  'linked': [personId: number, relationType: RelationType]
  'cancel': []
}>()

const { allPersons, allRelationships, getFamilyNameById, profilePictures } = useFamilyTree()

// Search state
const searchQuery = ref('')
const selectedPerson = ref<Person | null>(null)
const isLinking = ref(false)

// All persons for search (excluding current person and already linked)
const searchablePersons = computed(() => {
  if (!props.relativeTo?.id) return allPersons.value

  // Get already linked person IDs
  const linkedIds = new Set<number>()
  linkedIds.add(props.relativeTo.id)

  for (const rel of allRelationships.value) {
    if (rel.personId1 === props.relativeTo.id) linkedIds.add(rel.personId2)
    if (rel.personId2 === props.relativeTo.id) linkedIds.add(rel.personId1)
  }

  return allPersons.value.filter(p => p.id && !linkedIds.has(p.id))
})

// Smart search with ranking
const searchResults = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query || query.length < 2) return []

  const results: Array<{ person: Person; score: number; reasons: string[] }> = []

  for (const person of searchablePersons.value) {
    const name = getDisplayName(person).toLowerCase()
    if (!name.includes(query)) continue

    let score = 0
    const reasons: string[] = []

    // Exact name match bonus
    if (name.startsWith(query)) {
      score += 20
    }

    // Same location bonus
    if (props.relativeTo?.birthPlace && person.birthPlace) {
      if (person.birthPlace.toLowerCase() === props.relativeTo.birthPlace.toLowerCase()) {
        score += 30
        reasons.push('Same birth place')
      }
    }

    if (props.relativeTo?.residenceLocation && person.residenceLocation) {
      if (person.residenceLocation.toLowerCase() === props.relativeTo.residenceLocation.toLowerCase()) {
        score += 20
        reasons.push('Same residence')
      }
    }

    // Same family name bonus
    if (props.relativeTo?.familyId && person.familyId === props.relativeTo.familyId) {
      score += 40
      reasons.push('Same family')
    }

    // Has more data bonus (photos, bio, etc.)
    if (person.profilePictureTagId) score += 10
    if (person.bio && person.bio.length > 50) score += 5
    if (person.birthDate) score += 5

    // Count family members (persons with relationships)
    const familySize = countFamilyMembers(person.id!)
    if (familySize > 1) {
      score += Math.min(familySize * 2, 20)
      reasons.push(`${familySize} family members`)
    }

    results.push({ person, score, reasons })
  }

  // Sort by score descending
  return results.sort((a, b) => b.score - a.score).slice(0, 10)
})

// Count connected family members for a person
function countFamilyMembers(personId: number): number {
  const visited = new Set<number>()
  const queue = [personId]

  while (queue.length > 0 && visited.size < 50) {
    const current = queue.shift()!
    if (visited.has(current)) continue
    visited.add(current)

    for (const rel of allRelationships.value) {
      if (rel.personId1 === current && !visited.has(rel.personId2)) {
        queue.push(rel.personId2)
      }
      if (rel.personId2 === current && !visited.has(rel.personId1)) {
        queue.push(rel.personId1)
      }
    }
  }

  return visited.size
}

// Get family preview for selected person
const familyPreview = computed(() => {
  if (!selectedPerson.value?.id) return null

  const personId = selectedPerson.value.id
  const preview: {
    parents: Person[]
    spouses: Person[]
    children: Person[]
    siblings: Person[]
  } = {
    parents: [],
    spouses: [],
    children: [],
    siblings: []
  }

  // Find direct relationships
  for (const rel of allRelationships.value) {
    let otherId: number | null = null
    let relType: string | null = null

    if (rel.personId1 === personId) {
      otherId = rel.personId2
      relType = rel.type
    } else if (rel.personId2 === personId) {
      otherId = rel.personId1
      // Inverse the relationship type
      if (rel.type === 'parent') relType = 'child'
      else if (rel.type === 'child') relType = 'parent'
      else relType = rel.type
    }

    if (otherId && relType) {
      const otherPerson = allPersons.value.find(p => p.id === otherId)
      if (otherPerson) {
        if (relType === 'child') preview.parents.push(otherPerson)
        else if (relType === 'parent') preview.children.push(otherPerson)
        else if (relType === 'spouse') preview.spouses.push(otherPerson)
      }
    }
  }

  // Find siblings (share at least one parent)
  if (preview.parents.length > 0) {
    const parentIds = preview.parents.map(p => p.id!)
    for (const rel of allRelationships.value) {
      if (rel.type === 'child' || rel.type === 'parent') {
        let childId: number | null = null
        let parentId: number | null = null

        if (rel.type === 'child') {
          childId = rel.personId1
          parentId = rel.personId2
        } else {
          childId = rel.personId2
          parentId = rel.personId1
        }

        if (parentIds.includes(parentId!) && childId !== personId) {
          const sibling = allPersons.value.find(p => p.id === childId)
          if (sibling && !preview.siblings.some(s => s.id === sibling.id)) {
            preview.siblings.push(sibling)
          }
        }
      }
    }
  }

  return preview
})

// Get profile picture URL
function getProfilePic(personId: number): string | undefined {
  return profilePictures.value.get(personId)
}

// Get initials for avatar
function getInitials(person: Person): string {
  const name = getDisplayName(person)
  const parts = name.split(' ').filter(Boolean)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

// Format birth year
function getBirthYear(person: Person): string | null {
  if (!person.birthDate) return null
  return person.birthDate.split('-')[0]
}

// Relation type label
const relationLabel = computed(() => {
  switch (props.relationType) {
    case 'parent': return 'Parent'
    case 'child': return 'Child'
    case 'spouse': return 'Spouse'
    default: return 'Relative'
  }
})

// Handle link confirmation
async function handleLink() {
  if (!selectedPerson.value?.id || !props.relativeTo?.id) return

  isLinking.value = true
  try {
    // Create the relationship
    await relationshipRepository.create(
      props.relativeTo.id,
      selectedPerson.value.id,
      props.relationType
    )

    emit('linked', selectedPerson.value.id, props.relationType)
    handleClose()
  } catch (error) {
    console.error('Failed to link person:', error)
  } finally {
    isLinking.value = false
  }
}

// Close modal
function handleClose() {
  searchQuery.value = ''
  selectedPerson.value = null
  emit('update:show', false)
  emit('cancel')
}

// Select person for preview
function selectForPreview(person: Person) {
  selectedPerson.value = person
}

// Go back to search results
function backToSearch() {
  selectedPerson.value = null
}

// Reset when modal opens/closes
watch(() => props.show, (newVal) => {
  if (!newVal) {
    searchQuery.value = ''
    selectedPerson.value = null
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="show"
        class="fixed inset-0 z-[9999] flex items-center justify-center p-4"
        @click.self="handleClose"
      >
        <!-- Backdrop -->
        <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="handleClose"></div>

        <!-- Modal -->
        <div class="relative w-full max-w-2xl max-h-[85vh] bg-theme-primary border border-theme rounded-xl shadow-2xl overflow-hidden flex flex-col">
          <!-- Header -->
          <div class="flex items-center justify-between px-6 py-4 border-b border-theme bg-theme-secondary">
            <div>
              <h2 class="text-lg font-semibold text-theme-primary">
                Link Existing Person as {{ relationLabel }}
              </h2>
              <p v-if="relativeTo" class="text-sm text-theme-muted">
                Adding {{ relationLabel.toLowerCase() }} to {{ getDisplayName(relativeTo) }}
              </p>
            </div>
            <button
              @click="handleClose"
              class="p-2 text-theme-muted hover:text-theme-primary hover:bg-theme-tertiary rounded-lg transition-colors"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Content -->
          <div class="flex-1 overflow-hidden flex">
            <!-- Search Panel (left side when preview is open) -->
            <div
              :class="[
                'flex flex-col overflow-hidden transition-all duration-300',
                selectedPerson ? 'w-1/2 border-r border-theme' : 'w-full'
              ]"
            >
              <!-- Search Input -->
              <div class="p-4 border-b border-theme">
                <div class="relative">
                  <input
                    v-model="searchQuery"
                    type="text"
                    placeholder="Search by name..."
                    class="w-full pl-10 pr-4 py-3 text-sm bg-theme-secondary border border-theme rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] text-theme-primary placeholder:text-theme-muted"
                    autofocus
                  />
                  <svg
                    class="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-theme-muted"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <p class="mt-2 text-xs text-theme-muted">
                  Type at least 2 characters to search. Results are ranked by relevance.
                </p>
              </div>

              <!-- Search Results -->
              <div class="flex-1 overflow-y-auto">
                <!-- Empty state -->
                <div v-if="searchQuery.length < 2" class="p-8 text-center text-theme-muted">
                  <svg class="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                  <p>Search for people in the database</p>
                  <p class="text-sm mt-1">Find and link existing family members</p>
                </div>

                <!-- No results -->
                <div v-else-if="searchResults.length === 0" class="p-8 text-center text-theme-muted">
                  <svg class="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p>No results found for "{{ searchQuery }}"</p>
                  <p class="text-sm mt-1">Try a different name or spelling</p>
                </div>

                <!-- Results list -->
                <div v-else class="divide-y divide-theme">
                  <button
                    v-for="result in searchResults"
                    :key="result.person.id"
                    @click="selectForPreview(result.person)"
                    :class="[
                      'w-full px-4 py-3 text-left hover:bg-theme-secondary transition-colors flex items-start gap-3',
                      selectedPerson?.id === result.person.id ? 'bg-theme-secondary' : ''
                    ]"
                  >
                    <!-- Avatar -->
                    <div class="w-12 h-12 rounded-full overflow-hidden bg-theme-tertiary flex-shrink-0 flex items-center justify-center">
                      <img
                        v-if="getProfilePic(result.person.id!)"
                        :src="getProfilePic(result.person.id!)"
                        :alt="getDisplayName(result.person)"
                        class="w-full h-full object-cover"
                      />
                      <span v-else class="text-sm font-medium text-theme-muted">
                        {{ getInitials(result.person) }}
                      </span>
                    </div>

                    <!-- Info -->
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="font-medium text-theme-primary truncate">
                          {{ getDisplayName(result.person) }}
                        </span>
                        <span v-if="getBirthYear(result.person)" class="text-xs text-theme-muted">
                          b. {{ getBirthYear(result.person) }}
                        </span>
                      </div>

                      <!-- Location & Family -->
                      <div class="flex items-center gap-2 mt-0.5 text-sm text-theme-muted">
                        <span v-if="result.person.birthPlace">{{ result.person.birthPlace }}</span>
                        <span v-if="result.person.birthPlace && getFamilyNameById(result.person.familyId)">·</span>
                        <span v-if="getFamilyNameById(result.person.familyId)">
                          {{ getFamilyNameById(result.person.familyId) }}
                        </span>
                      </div>

                      <!-- Relevance reasons -->
                      <div v-if="result.reasons.length > 0" class="flex flex-wrap gap-1 mt-1">
                        <span
                          v-for="reason in result.reasons"
                          :key="reason"
                          class="px-1.5 py-0.5 text-[10px] font-medium bg-[var(--accent-bg)]/20 text-[var(--accent-text)] rounded"
                        >
                          {{ reason }}
                        </span>
                      </div>
                    </div>

                    <!-- Chevron -->
                    <svg class="w-5 h-5 text-theme-muted flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- Preview Panel (right side) -->
            <Transition name="slide">
              <div v-if="selectedPerson" class="w-1/2 flex flex-col overflow-hidden">
                <!-- Preview Header -->
                <div class="p-4 border-b border-theme bg-theme-secondary">
                  <button
                    @click="backToSearch"
                    class="flex items-center gap-1 text-sm text-theme-muted hover:text-theme-primary mb-3"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
                    </svg>
                    Back to results
                  </button>

                  <div class="flex items-center gap-3">
                    <!-- Large Avatar -->
                    <div class="w-16 h-16 rounded-full overflow-hidden bg-theme-tertiary flex-shrink-0 flex items-center justify-center">
                      <img
                        v-if="getProfilePic(selectedPerson.id!)"
                        :src="getProfilePic(selectedPerson.id!)"
                        :alt="getDisplayName(selectedPerson)"
                        class="w-full h-full object-cover"
                      />
                      <span v-else class="text-lg font-medium text-theme-muted">
                        {{ getInitials(selectedPerson) }}
                      </span>
                    </div>

                    <div>
                      <h3 class="text-lg font-semibold text-theme-primary">
                        {{ getDisplayName(selectedPerson) }}
                      </h3>
                      <p class="text-sm text-theme-muted">
                        <span v-if="getBirthYear(selectedPerson)">Born {{ getBirthYear(selectedPerson) }}</span>
                        <span v-if="getBirthYear(selectedPerson) && selectedPerson.birthPlace"> · </span>
                        <span v-if="selectedPerson.birthPlace">{{ selectedPerson.birthPlace }}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <!-- Family Preview -->
                <div class="flex-1 overflow-y-auto p-4">
                  <h4 class="text-sm font-medium text-theme-primary mb-3">Family Members</h4>

                  <div v-if="familyPreview" class="space-y-4">
                    <!-- Parents -->
                    <div v-if="familyPreview.parents.length > 0">
                      <p class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Parents</p>
                      <div class="space-y-2">
                        <div
                          v-for="parent in familyPreview.parents"
                          :key="parent.id"
                          class="flex items-center gap-2 p-2 bg-theme-secondary rounded-lg"
                        >
                          <div class="w-8 h-8 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center">
                            <img
                              v-if="getProfilePic(parent.id!)"
                              :src="getProfilePic(parent.id!)"
                              class="w-full h-full object-cover"
                            />
                            <span v-else class="text-xs text-theme-muted">{{ getInitials(parent) }}</span>
                          </div>
                          <span class="text-sm text-theme-primary">{{ getDisplayName(parent) }}</span>
                        </div>
                      </div>
                    </div>

                    <!-- Spouse -->
                    <div v-if="familyPreview.spouses.length > 0">
                      <p class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Spouse</p>
                      <div class="space-y-2">
                        <div
                          v-for="spouse in familyPreview.spouses"
                          :key="spouse.id"
                          class="flex items-center gap-2 p-2 bg-theme-secondary rounded-lg"
                        >
                          <div class="w-8 h-8 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center">
                            <img
                              v-if="getProfilePic(spouse.id!)"
                              :src="getProfilePic(spouse.id!)"
                              class="w-full h-full object-cover"
                            />
                            <span v-else class="text-xs text-theme-muted">{{ getInitials(spouse) }}</span>
                          </div>
                          <span class="text-sm text-theme-primary">{{ getDisplayName(spouse) }}</span>
                        </div>
                      </div>
                    </div>

                    <!-- Siblings -->
                    <div v-if="familyPreview.siblings.length > 0">
                      <p class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Siblings</p>
                      <div class="space-y-2">
                        <div
                          v-for="sibling in familyPreview.siblings"
                          :key="sibling.id"
                          class="flex items-center gap-2 p-2 bg-theme-secondary rounded-lg"
                        >
                          <div class="w-8 h-8 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center">
                            <img
                              v-if="getProfilePic(sibling.id!)"
                              :src="getProfilePic(sibling.id!)"
                              class="w-full h-full object-cover"
                            />
                            <span v-else class="text-xs text-theme-muted">{{ getInitials(sibling) }}</span>
                          </div>
                          <span class="text-sm text-theme-primary">{{ getDisplayName(sibling) }}</span>
                        </div>
                      </div>
                    </div>

                    <!-- Children -->
                    <div v-if="familyPreview.children.length > 0">
                      <p class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Children</p>
                      <div class="space-y-2">
                        <div
                          v-for="child in familyPreview.children"
                          :key="child.id"
                          class="flex items-center gap-2 p-2 bg-theme-secondary rounded-lg"
                        >
                          <div class="w-8 h-8 rounded-full overflow-hidden bg-theme-tertiary flex items-center justify-center">
                            <img
                              v-if="getProfilePic(child.id!)"
                              :src="getProfilePic(child.id!)"
                              class="w-full h-full object-cover"
                            />
                            <span v-else class="text-xs text-theme-muted">{{ getInitials(child) }}</span>
                          </div>
                          <span class="text-sm text-theme-primary">{{ getDisplayName(child) }}</span>
                        </div>
                      </div>
                    </div>

                    <!-- No family members -->
                    <div
                      v-if="!familyPreview.parents.length && !familyPreview.spouses.length && !familyPreview.siblings.length && !familyPreview.children.length"
                      class="text-center text-theme-muted py-4"
                    >
                      <p class="text-sm">No family members linked yet</p>
                    </div>
                  </div>

                  <!-- Bio if exists -->
                  <div v-if="selectedPerson.bio" class="mt-4 pt-4 border-t border-theme">
                    <p class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Bio</p>
                    <p class="text-sm text-theme-secondary">{{ selectedPerson.bio }}</p>
                  </div>
                </div>

                <!-- Link Button -->
                <div class="p-4 border-t border-theme bg-theme-secondary">
                  <button
                    @click="handleLink"
                    :disabled="isLinking"
                    class="w-full py-3 bg-[var(--accent-bg)] text-white font-medium rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <svg v-if="!isLinking" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    <span v-if="isLinking">Linking...</span>
                    <span v-else>Link as {{ relationLabel }}</span>
                  </button>
                  <p class="text-xs text-theme-muted text-center mt-2">
                    This will connect {{ getDisplayName(selectedPerson) }} as {{ relationLabel.toLowerCase() }} of {{ relativeTo ? getDisplayName(relativeTo) : 'selected person' }}
                  </p>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* Modal transition */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

/* Slide transition for preview panel */
.slide-enter-active,
.slide-leave-active {
  transition: transform 0.3s ease, opacity 0.3s ease;
}

.slide-enter-from {
  transform: translateX(100%);
  opacity: 0;
}

.slide-leave-to {
  transform: translateX(100%);
  opacity: 0;
}
</style>
