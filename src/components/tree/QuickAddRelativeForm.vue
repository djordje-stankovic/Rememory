<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'
import { useToastStore } from '../../stores/toastStore'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { syncPersonToLifeEvents } from '../../services/lifeEventSync'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import LinkExistingPersonModal from './LinkExistingPersonModal.vue'

export type RelativeType = 'child' | 'parent' | 'spouse' | 'sibling'

const props = defineProps<{
  show: boolean
  relativeOf: Person | null
  relationType: RelativeType | null
  x?: number
  y?: number
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', personId: number, familyId: number | undefined): void
}>()

const { t } = useI18n()
const toast = useToastStore()
const { refresh } = useFamilyTree()

// Tab state: 'create' or 'link'
const activeTab = ref<'create' | 'link'>('create')
const showLinkModal = ref(false)

// Form refs
const firstNameInput = ref<HTMLInputElement | null>(null)

// Form data
const firstName = ref('')
const lastName = ref('')
const gender = ref<'male' | 'female' | null>(null)
const birthYear = ref('')
const birthPlace = ref('')

// State
const isSaving = ref(false)

// Computed
const relationLabel = computed(() => {
  if (!props.relationType || !props.relativeOf) return ''
  const name = getDisplayName(props.relativeOf)
  switch (props.relationType) {
    case 'child': return t('person.childOf', { name })
    case 'parent': return t('person.parentOf', { name })
    case 'spouse': return t('person.spouseOf', { name })
    case 'sibling': return t('person.siblingOf', { name })
  }
})

const canSave = computed(() => {
  return firstName.value.trim().length > 0 && lastName.value.trim().length > 0
})

// Map relation type for LinkExistingPersonModal
// For sibling, we'll handle it specially in handlePersonLinked
const linkModalRelationType = computed(() => {
  if (props.relationType === 'sibling') return 'child' // Will be handled specially
  return props.relationType || 'parent'
})

// Prefill lastName based on relation type and target person's gender
watch(() => props.show, async (show) => {
  if (show && props.relativeOf) {
    // Reset form and tab
    activeTab.value = 'create'
    firstName.value = ''
    gender.value = null
    birthYear.value = ''
    birthPlace.value = props.relativeOf.birthPlace || ''

    // Prefill lastName based on relation type
    if (props.relationType === 'child') {
      // Child gets father's last name (or mother's if no spouse)
      lastName.value = props.relativeOf.lastName || ''
    } else if (props.relationType === 'spouse') {
      // Spouse might take the other's last name (or keep their own)
      lastName.value = ''
    } else if (props.relationType === 'sibling') {
      // Sibling has same last name
      lastName.value = props.relativeOf.lastName || ''
    } else if (props.relationType === 'parent') {
      // Parent - child might have taken father's name
      lastName.value = props.relativeOf.lastName || ''
    }

    // Suggest gender based on relation type
    if (props.relationType === 'spouse' && props.relativeOf.gender) {
      // Spouse is usually opposite gender
      gender.value = props.relativeOf.gender === 'male' ? 'female' : 'male'
    }

    await nextTick()
    firstNameInput.value?.focus()
  }
})

const handleSave = async () => {
  if (!canSave.value || !props.relativeOf?.id || !props.relationType) return

  isSaving.value = true

  try {
    // Create birth date from year if provided
    let birthDate: string | undefined
    if (birthYear.value) {
      const year = parseInt(birthYear.value)
      if (!isNaN(year) && year >= 1800 && year <= new Date().getFullYear()) {
        birthDate = `${year}-01-01`
      }
    }

    // Create person with same familyId as relative
    const personId = await personRepository.create({
      firstName: firstName.value.trim(),
      lastName: lastName.value.trim(),
      gender: gender.value || undefined,
      birthDate,
      birthPlace: birthPlace.value.trim() || undefined,
      familyId: props.relativeOf.familyId, // IMPORTANT: Same family
      bio: '',
      anecdotes: [],
    })

    // Auto-sync person details to life events
    syncPersonToLifeEvents(personId).catch(err =>
      console.error('[lifeEventSync] Failed:', err)
    )

    // Create relationship based on type
    // Relationship convention: personId1 -> type -> personId2
    // means "personId1 IS [type] OF personId2"
    // e.g., "Ana -> child -> Marko" means "Ana is child of Marko" (Marko is Ana's parent)
    // e.g., "Ana -> parent -> Marko" means "Ana is parent of Marko" (Ana is Marko's parent)
    if (props.relationType === 'sibling') {
      // For siblings, we need to find a common parent
      const relationships = await relationshipRepository.getByPersonId(props.relativeOf.id)
      const parentRelationships = relationships.filter(r => {
        // Find where relativeOf is the child (type='child' and personId1=relativeOf)
        return r.personId1 === props.relativeOf!.id && r.type === 'child'
      })

      if (parentRelationships.length > 0) {
        // Add same parents to the new person
        for (const rel of parentRelationships) {
          const parentId = rel.personId2 // personId2 is the parent
          // newPerson -> child -> parent (newPerson is child of parent)
          await relationshipRepository.create(personId, parentId, 'child')
        }
      } else {
        // No parents found - just show a message
        toast.info(t('toast.siblingAdded'))
      }
    } else if (props.relationType === 'child') {
      // Adding a child to relativeOf (relativeOf becomes parent)
      // newPerson -> child -> relativeOf (newPerson is child of relativeOf)
      await relationshipRepository.create(personId, props.relativeOf.id, 'child')

      // Also link to the spouse (other parent) if they have one
      const relationships = await relationshipRepository.getByPersonId(props.relativeOf.id)
      const spouseRel = relationships.find(r => r.type === 'spouse')
      if (spouseRel) {
        const spouseId = spouseRel.personId1 === props.relativeOf.id
          ? spouseRel.personId2
          : spouseRel.personId1
        // newPerson -> child -> spouse (newPerson is also child of spouse)
        await relationshipRepository.create(personId, spouseId, 'child')
      }
    } else if (props.relationType === 'parent') {
      // Adding a parent to relativeOf (relativeOf becomes child)
      // relativeOf -> child -> newPerson (relativeOf is child of newPerson)
      await relationshipRepository.create(props.relativeOf.id, personId, 'child')
    } else if (props.relationType === 'spouse') {
      // Adding a spouse - symmetrical relationship
      await relationshipRepository.create(personId, props.relativeOf.id, 'spouse')
    }

    toast.success(t('toast.personAdded', { name: firstName.value, type: props.relationType }))
    emit('saved', personId, props.relativeOf.familyId)
    emit('close')

  } catch (error) {
    console.error('Failed to create person:', error)
    toast.error(t('toast.addFailed'))
  } finally {
    isSaving.value = false
  }
}

const handleClose = () => {
  activeTab.value = 'create'
  emit('close')
}

// Handle link existing person
const handleOpenLinkModal = () => {
  showLinkModal.value = true
}

const handlePersonLinked = async (personId: number) => {
  showLinkModal.value = false
  toast.success(t('toast.personLinked'))
  await refresh()
  emit('saved', personId, props.relativeOf?.familyId)
  emit('close')
}

const handleLinkModalCancel = () => {
  showLinkModal.value = false
}

// Handle escape key
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    handleClose()
  } else if (e.key === 'Enter' && canSave.value && !isSaving.value) {
    handleSave()
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="show"
        class="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4"
        @click.self="handleClose"
      >
        <div
          class="bg-theme-secondary border border-theme rounded-xl shadow-2xl w-full max-w-md overflow-hidden"
          @keydown.stop="handleKeydown"
        >
          <!-- Header -->
          <div class="px-5 py-4 border-b border-theme">
            <h3 class="text-lg font-semibold text-theme-primary" style="font-family: 'Libre Baskerville', serif;">
              {{ t('person.addPerson') }}
            </h3>
            <p class="text-sm text-theme-muted mt-1">{{ relationLabel }}</p>

            <!-- Tabs -->
            <div class="flex gap-1 mt-4 p-1 bg-theme-tertiary rounded-lg">
              <button
                @click="activeTab = 'create'"
                :class="[
                  'flex-1 px-4 py-2 text-sm font-medium rounded-md transition-all',
                  activeTab === 'create'
                    ? 'bg-theme-secondary text-theme-primary shadow-sm'
                    : 'text-theme-muted hover:text-theme-secondary'
                ]"
              >
                {{ t('person.createNew') }}
              </button>
              <button
                @click="activeTab = 'link'"
                :class="[
                  'flex-1 px-4 py-2 text-sm font-medium rounded-md transition-all',
                  activeTab === 'link'
                    ? 'bg-theme-secondary text-theme-primary shadow-sm'
                    : 'text-theme-muted hover:text-theme-secondary'
                ]"
              >
                {{ t('person.linkExisting') }}
              </button>
            </div>
          </div>

          <!-- Create New Form -->
          <div v-if="activeTab === 'create'" class="p-5 space-y-4">
            <!-- Name row -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-theme-secondary mb-1">
                  {{ t('person.firstName') }} <span class="text-red-400">*</span>
                </label>
                <input
                  ref="firstNameInput"
                  v-model="firstName"
                  type="text"
                  placeholder="e.g., Marko"
                  class="w-full px-3 py-2 text-sm border border-theme rounded-lg bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)]"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-theme-secondary mb-1">
                  {{ t('person.lastName') }} <span class="text-red-400">*</span>
                </label>
                <input
                  v-model="lastName"
                  type="text"
                  placeholder="e.g., Petrović"
                  class="w-full px-3 py-2 text-sm border border-theme rounded-lg bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)]"
                />
              </div>
            </div>

            <!-- Gender -->
            <div>
              <label class="block text-xs font-medium text-theme-secondary mb-2">{{ t('person.gender') }}</label>
              <div class="flex gap-4">
                <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                  <input
                    type="radio"
                    v-model="gender"
                    value="male"
                    class="accent-[var(--accent-bg)]"
                  />
                  {{ t('person.maleGender') }}
                </label>
                <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                  <input
                    type="radio"
                    v-model="gender"
                    value="female"
                    class="accent-[var(--accent-bg)]"
                  />
                  {{ t('person.femaleGender') }}
                </label>
              </div>
            </div>

            <!-- Birth year and place -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-theme-secondary mb-1">{{ t('person.birthYear') }}</label>
                <input
                  v-model="birthYear"
                  type="text"
                  inputmode="numeric"
                  pattern="[0-9]*"
                  placeholder="e.g., 1985"
                  maxlength="4"
                  class="w-full px-3 py-2 text-sm border border-theme rounded-lg bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)]"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-theme-secondary mb-1">{{ t('person.birthPlace') }}</label>
                <input
                  v-model="birthPlace"
                  type="text"
                  placeholder="e.g., Belgrade"
                  class="w-full px-3 py-2 text-sm border border-theme rounded-lg bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)]"
                />
              </div>
            </div>
          </div>

          <!-- Link Existing Tab Content -->
          <div v-else class="p-5">
            <div class="text-center py-6">
              <svg class="w-16 h-16 mx-auto mb-4 text-theme-muted opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <h4 class="text-lg font-medium text-theme-primary mb-2">{{ t('addPerson.linkAnExisting') }}</h4>
              <p class="text-sm text-theme-muted mb-6 max-w-sm mx-auto">
                {{ t('addPerson.linkSearchDesc', { type: relationType, name: relativeOf ? getDisplayName(relativeOf) : '' }) }}
              </p>

              <!-- Sibling note -->
              <div v-if="relationType === 'sibling'" class="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg text-sm text-yellow-200 max-w-sm mx-auto">
                {{ t('addPerson.siblingTip') }}
              </div>

              <button
                @click="handleOpenLinkModal"
                :disabled="relationType === 'sibling'"
                class="px-6 py-3 bg-[var(--accent-bg)] text-white font-medium rounded-lg hover:opacity-90 transition-opacity inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                {{ t('addPerson.searchAndLink') }}
              </button>
            </div>
          </div>

          <!-- Footer -->
          <div v-if="activeTab === 'create'" class="px-5 py-4 border-t border-theme bg-theme-tertiary flex justify-end gap-3">
            <button
              @click="handleClose"
              class="px-4 py-2 text-sm text-theme-secondary hover:text-theme-primary transition-colors"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              @click="handleSave"
              :disabled="!canSave || isSaving"
              class="px-5 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {{ isSaving ? t('person.adding') : t('person.addPersonBtn') }}
            </button>
          </div>

          <!-- Footer for Link tab -->
          <div v-else class="px-5 py-4 border-t border-theme bg-theme-tertiary flex justify-end">
            <button
              @click="handleClose"
              class="px-4 py-2 text-sm text-theme-secondary hover:text-theme-primary transition-colors"
            >
              {{ t('common.cancel') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Link Existing Person Modal -->
    <LinkExistingPersonModal
      v-model:show="showLinkModal"
      :relation-type="linkModalRelationType"
      :relative-to="relativeOf"
      @linked="handlePersonLinked"
      @cancel="handleLinkModalCancel"
    />
  </Teleport>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
