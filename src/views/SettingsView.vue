<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { setLocale, getLocale } from '../i18n'
import { useAuth } from '../composables/useAuth'
import { usePermissions } from '../composables/usePermissions'
import { useTheme } from '../composables/useTheme'
import { useAppearance } from '../composables/useAppearance'
import { familyAccessRepository } from '../db/repositories/FamilyAccessRepository'
import { familyRepository } from '../db/repositories/FamilyRepository'
import InviteCodeGenerator from '../components/auth/InviteCodeGenerator.vue'
import PersonLinker from '../components/auth/PersonLinker.vue'
import type { Family } from '../types'
import { getDisplayName } from '../types'
import { roleLabels } from '../types/user'
import { seedHistoricalFamilies } from '../db/seedHistoricalFamilies'
import { importAsFamily, readExportFile } from '../db/importAsFamily'
import type { ExportData } from '../db/exportImport'
import { useToastStore } from '../stores/toastStore'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'

const router = useRouter()
const { t } = useI18n()
const currentLocale = ref(getLocale())

function switchLocale(locale: 'sr' | 'en') {
  currentLocale.value = locale
  setLocale(locale)
}
const {
  currentUser,
  currentPerson,
  familyAccesses,
  isLoggedIn,
  logout,
  updateProfile,
  linkToPerson,
  unlinkFromPerson,
  redeemInviteCode,
  refreshFamilyAccesses,
} = useAuth()
const { canInviteToFamily } = usePermissions()
const toast = useToastStore()
const { isDark, toggleTheme } = useTheme()
const {
  nodeSize,
  maleColor,
  femaleColor,
  neutralColor,
  showParticles,
  resetToDefaults
} = useAppearance()

// Redirect if not logged in
if (!isLoggedIn.value) {
  router.replace('/login')
}

// Profile editing state
const isEditingProfile = ref(false)
const profileForm = reactive({
  displayName: '',
})
const isSavingProfile = ref(false)

// Invite code redemption state
const inviteCodeInput = ref('')
const inviteCodeError = ref<string | null>(null)
const inviteCodeSuccess = ref(false)
const isRedeemingCode = ref(false)

// Person linking state
const isLinkingPerson = ref(false)

// Historical families seeding state
const isSeedingHistorical = ref(false)
const seedingComplete = ref(false)

// Import as family state
const isImportingAsFamily = ref(false)
const importAsFamilyName = ref('')
const importAsFamilyDescription = ref('')
const importIncludePhotos = ref(false)
const importFileData = ref<ExportData | null>(null)
const importFileName = ref<string | null>(null)
const importFileInput = ref<HTMLInputElement | null>(null)

// Grant family access state
const allFamiliesForAccess = ref<Family[]>([])
const selectedFamilyIdForAccess = ref<number | null>(null)
const isGrantingAccess = ref(false)

// Fix family tree state
const isFixingFamilyTree = ref(false)
const familyTreeFixed = ref(false)
const fixedPersonsCount = ref(0)

// Family data
const userFamilies = ref<Array<{ access: typeof familyAccesses.value[0]; family: Family }>>([])

// Load family details
onMounted(async () => {
  await loadFamilyData()
  await loadAllFamilies()
  if (currentUser.value) {
    profileForm.displayName = currentUser.value.displayName
  }
})

const loadFamilyData = async () => {
  if (!currentUser.value?.id) return
  const data = await familyAccessRepository.getUserFamilies(currentUser.value.id)
  userFamilies.value = data
}

// Load all families for granting access
const loadAllFamilies = async () => {
  allFamiliesForAccess.value = await familyRepository.getAll()
}

// Get families user doesn't have access to yet
const familiesWithoutAccess = computed(() => {
  const accessedIds = new Set(userFamilies.value.map(uf => uf.family.id))
  return allFamiliesForAccess.value.filter(f => f.id && !accessedIds.has(f.id))
})

// Grant owner access to a family
const handleGrantAccess = async () => {
  if (!currentUser.value?.id || !selectedFamilyIdForAccess.value) return

  isGrantingAccess.value = true
  try {
    await familyAccessRepository.grant({
      userId: currentUser.value.id,
      familyId: selectedFamilyIdForAccess.value,
      role: 'owner'
    })
    await refreshFamilyAccesses()
    await loadFamilyData()
    selectedFamilyIdForAccess.value = null
    toast.success(t('toast.accessGranted'))
  } catch (error) {
    console.error('Failed to grant access:', error)
    toast.error(t('toast.accessFailed'))
  } finally {
    isGrantingAccess.value = false
  }
}

// Fix family tree - create unique family and migrate connected persons
const handleFixFamilyTree = async () => {
  if (!currentUser.value?.id || !currentPerson.value?.id) {
    toast.error(t('toast.needLinkedPerson'))
    return
  }

  isFixingFamilyTree.value = true
  try {
    // 1. Get current person's info
    const myPerson = currentPerson.value
    const oldFamilyId = myPerson.familyId

    // 2. Check if family already has correct owner
    if (oldFamilyId) {
      const oldFamily = await familyRepository.getById(oldFamilyId)
      if (oldFamily?.ownerId === currentUser.value.id) {
        toast.info(t('toast.treeAlreadyFixed'))
        familyTreeFixed.value = true
        return
      }
    }

    // 3. Create a new unique family for this user
    const newFamilyId = await familyRepository.create({
      name: myPerson.lastName,
      birthPlace: myPerson.birthPlace,
      ownerId: currentUser.value.id
    })

    // 4. Find all persons connected to my person through relationships
    const connectedPersonIds = new Set<number>([myPerson.id!])
    const toVisit = [myPerson.id!]

    while (toVisit.length > 0) {
      const personId = toVisit.pop()!
      const relationships = await relationshipRepository.getByPersonId(personId)

      for (const rel of relationships) {
        const otherId = rel.personId1 === personId ? rel.personId2 : rel.personId1
        if (!connectedPersonIds.has(otherId)) {
          // Only include persons from the same old family (don't steal from other users)
          const otherPerson = await personRepository.getById(otherId)
          if (otherPerson && otherPerson.familyId === oldFamilyId) {
            connectedPersonIds.add(otherId)
            toVisit.push(otherId)
          }
        }
      }
    }

    // 5. Update all connected persons to use new family
    for (const personId of connectedPersonIds) {
      await personRepository.update(personId, { familyId: newFamilyId })
    }

    // 6. Set founder
    await familyRepository.updateFounder(newFamilyId, myPerson.id!)

    // 7. Update family access - remove old, add new
    if (oldFamilyId) {
      // Check if we had access to old family, revoke it
      const oldAccess = familyAccesses.value.find(a => a.familyId === oldFamilyId)
      if (oldAccess?.id) {
        await familyAccessRepository.revoke(oldAccess.id)
      }
    }

    // Grant owner access to new family
    await familyAccessRepository.grant({
      userId: currentUser.value.id,
      familyId: newFamilyId,
      role: 'owner'
    })

    // 8. Refresh data
    await refreshFamilyAccesses()
    await loadFamilyData()
    await loadAllFamilies()

    fixedPersonsCount.value = connectedPersonIds.size
    familyTreeFixed.value = true
    toast.success(t('toast.treeFixed', { count: connectedPersonIds.size }))

  } catch (error) {
    console.error('Failed to fix family tree:', error)
    toast.error(t('toast.treeFixFailed'))
  } finally {
    isFixingFamilyTree.value = false
  }
}

// Profile editing
const startEditingProfile = () => {
  if (currentUser.value) {
    profileForm.displayName = currentUser.value.displayName
    isEditingProfile.value = true
  }
}

const cancelEditingProfile = () => {
  isEditingProfile.value = false
}

const saveProfile = async () => {
  if (isSavingProfile.value) return
  isSavingProfile.value = true

  try {
    await updateProfile({ displayName: profileForm.displayName })
    isEditingProfile.value = false
  } catch (e) {
    console.error('Failed to save profile:', e)
  } finally {
    isSavingProfile.value = false
  }
}

// Invite code redemption
const handleRedeemCode = async () => {
  if (isRedeemingCode.value || !inviteCodeInput.value.trim()) return

  inviteCodeError.value = null
  inviteCodeSuccess.value = false
  isRedeemingCode.value = true

  try {
    const result = await redeemInviteCode(inviteCodeInput.value.trim())
    if (result.success) {
      inviteCodeSuccess.value = true
      inviteCodeInput.value = ''
      await loadFamilyData()
    } else {
      inviteCodeError.value = result.error || t('settings.failedRedeem')
    }
  } catch (e) {
    inviteCodeError.value = t('settings.errorOccurred')
  } finally {
    isRedeemingCode.value = false
  }
}

// Person linking
const handlePersonLinked = async (personId: number) => {
  await linkToPerson(personId)
  isLinkingPerson.value = false
  await loadFamilyData()
}

const handleUnlinkPerson = async () => {
  if (confirm(t('settings.confirmUnlink'))) {
    await unlinkFromPerson()
  }
}

// Seed historical families
const handleSeedHistoricalFamilies = async () => {
  if (isSeedingHistorical.value) return

  isSeedingHistorical.value = true
  try {
    await seedHistoricalFamilies()
    seedingComplete.value = true
    toast.success(t('toast.historicalLoaded'))
    await loadFamilyData()
  } catch (error) {
    console.error('Failed to seed historical families:', error)
    toast.error(t('toast.historicalFailed'))
  } finally {
    isSeedingHistorical.value = false
  }
}

// Import as Family
const handleImportFileSelect = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  try {
    importFileName.value = file.name
    importFileData.value = await readExportFile(file)
    toast.success(t('toast.importLoaded', { count: importFileData.value.persons.length }))
  } catch (error) {
    console.error('Failed to read file:', error)
    toast.error(t('toast.importReadFailed'))
    importFileData.value = null
    importFileName.value = null
  }

  // Reset input so same file can be selected again
  input.value = ''
}

const handleImportAsFamily = async () => {
  if (!importFileData.value || !importAsFamilyName.value.trim()) return

  isImportingAsFamily.value = true
  try {
    const result = await importAsFamily(importFileData.value, {
      familyName: importAsFamilyName.value.trim(),
      familyDescription: importAsFamilyDescription.value.trim() || undefined,
      includePhotos: importIncludePhotos.value,
      grantAccessToUserId: currentUser.value?.id  // Grant owner access to current user
    })

    toast.success(t('toast.importSuccess', { persons: result.personCount, relationships: result.relationshipCount }))

    // Reset form
    importFileData.value = null
    importFileName.value = null
    importAsFamilyName.value = ''
    importAsFamilyDescription.value = ''
    importIncludePhotos.value = false

    // Refresh family accesses to include the new family
    await refreshFamilyAccesses()
    await loadFamilyData()
    await loadAllFamilies()
  } catch (error) {
    console.error('Failed to import:', error)
    toast.error(t('toast.importFailed'))
  } finally {
    isImportingAsFamily.value = false
  }
}

const cancelImportAsFamily = () => {
  importFileData.value = null
  importFileName.value = null
  importAsFamilyName.value = ''
  importAsFamilyDescription.value = ''
  importIncludePhotos.value = false
}

// Logout
const handleLogout = () => {
  logout()
  router.push('/')
}
</script>

<template>
  <div class="min-h-screen bg-theme-primary">
    <!-- Header -->
    <header class="border-b border-theme bg-theme-secondary">
      <div class="max-w-2xl mx-auto px-6 py-4 flex items-center justify-between">
        <h1 class="text-xl font-serif font-semibold text-theme-primary">{{ t('settings.title') }}</h1>
        <router-link
          to="/builder"
          class="text-sm text-theme-muted hover:text-theme-primary transition-colors"
        >
          {{ t('settings.backToTree') }}
        </router-link>
      </div>
    </header>

    <div class="max-w-2xl mx-auto px-6 py-8 space-y-8">
      <!-- Profile Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.profile') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <div v-if="!isEditingProfile">
            <div class="flex items-start justify-between">
              <div>
                <p class="text-sm text-theme-muted">{{ t('settings.displayName') }}</p>
                <p class="text-theme-primary">{{ currentUser?.displayName }}</p>
              </div>
              <button
                @click="startEditingProfile"
                class="text-sm text-[var(--accent-text)] hover:underline"
              >
                {{ t('settings.edit') }}
              </button>
            </div>
            <div class="mt-4">
              <p class="text-sm text-theme-muted">{{ t('settings.email') }}</p>
              <p class="text-theme-primary">{{ currentUser?.email }}</p>
            </div>
          </div>

          <form v-else @submit.prevent="saveProfile" class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('settings.displayName') }}</label>
              <input
                v-model="profileForm.displayName"
                type="text"
                required
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
              />
            </div>
            <div class="flex gap-2">
              <button
                type="submit"
                :disabled="isSavingProfile"
                class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {{ isSavingProfile ? t('settings.saving') : t('settings.save') }}
              </button>
              <button
                type="button"
                @click="cancelEditingProfile"
                class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
              >
                {{ t('settings.cancel') }}
              </button>
            </div>
          </form>
        </div>
      </section>

      <!-- Appearance Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.appearance') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-6">
          <!-- Language Toggle -->
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-theme-primary">{{ t('settings.language') }}</p>
            </div>
            <div class="flex gap-1 border border-theme rounded-lg overflow-hidden">
              <button
                @click="switchLocale('sr')"
                :class="[
                  'px-3 py-1.5 text-sm transition-colors',
                  currentLocale === 'sr' ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'text-theme-muted hover:text-theme-primary'
                ]"
              >
                Srpski
              </button>
              <button
                @click="switchLocale('en')"
                :class="[
                  'px-3 py-1.5 text-sm transition-colors',
                  currentLocale === 'en' ? 'bg-[var(--accent-bg)] text-[var(--accent-text)]' : 'text-theme-muted hover:text-theme-primary'
                ]"
              >
                English
              </button>
            </div>
          </div>

          <!-- Theme Toggle -->
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-theme-primary">{{ t('settings.theme') }}</p>
            </div>
            <button
              @click="toggleTheme"
              class="flex items-center gap-2 px-4 py-2 border border-theme rounded-lg hover:bg-theme-tertiary transition-colors"
            >
              <svg v-if="isDark" class="w-5 h-5 text-yellow-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
              </svg>
              <svg v-else class="w-5 h-5 text-indigo-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
              <span class="text-sm text-theme-primary">{{ isDark ? t('settings.dark') : t('settings.light') }}</span>
            </button>
          </div>

          <!-- Node Size -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <div>
                <p class="text-sm font-medium text-theme-primary">{{ t('settings.nodeSize') }}</p>
                <p class="text-xs text-theme-muted">{{ t('settings.nodeSizeDesc') }}</p>
              </div>
              <span class="text-sm text-theme-secondary">{{ nodeSize }}px</span>
            </div>
            <input
              type="range"
              v-model.number="nodeSize"
              min="30"
              max="60"
              step="5"
              class="w-full h-2 bg-theme-tertiary rounded-lg appearance-none cursor-pointer accent-[var(--accent-bg)]"
            />
            <div class="flex justify-between text-xs text-theme-muted mt-1">
              <span>{{ t('settings.small') }}</span>
              <span>{{ t('settings.large') }}</span>
            </div>
          </div>

          <!-- Colors -->
          <div class="space-y-4">
            <p class="text-sm font-medium text-theme-primary">{{ t('settings.personColors') }}</p>

            <div class="grid grid-cols-3 gap-4">
              <!-- Male Color -->
              <div>
                <label class="block text-xs text-theme-muted mb-2">{{ t('settings.male') }}</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    v-model="maleColor"
                    class="w-10 h-10 rounded cursor-pointer border border-theme"
                  />
                  <div
                    class="w-8 h-8 rounded-full border-2 border-white/20"
                    :style="{ backgroundColor: maleColor }"
                  ></div>
                </div>
              </div>

              <!-- Female Color -->
              <div>
                <label class="block text-xs text-theme-muted mb-2">{{ t('settings.female') }}</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    v-model="femaleColor"
                    class="w-10 h-10 rounded cursor-pointer border border-theme"
                  />
                  <div
                    class="w-8 h-8 rounded-full border-2 border-white/20"
                    :style="{ backgroundColor: femaleColor }"
                  ></div>
                </div>
              </div>

              <!-- Unknown/Neutral Color -->
              <div>
                <label class="block text-xs text-theme-muted mb-2">{{ t('settings.neutral') }}</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    v-model="neutralColor"
                    class="w-10 h-10 rounded cursor-pointer border border-theme"
                  />
                  <div
                    class="w-8 h-8 rounded-full border-2 border-white/20"
                    :style="{ backgroundColor: neutralColor }"
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Particles Toggle -->
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-theme-primary">{{ t('settings.backgroundParticles') }}</p>
              <p class="text-xs text-theme-muted">{{ t('settings.particlesDesc') }}</p>
            </div>
            <button
              @click="showParticles = !showParticles"
              class="relative w-12 h-6 rounded-full transition-colors"
              :class="showParticles ? 'bg-[var(--accent-bg)]' : 'bg-theme-tertiary'"
            >
              <span
                class="absolute top-1 w-4 h-4 bg-white rounded-full transition-transform"
                :class="showParticles ? 'left-7' : 'left-1'"
              ></span>
            </button>
          </div>

          <!-- Reset Button -->
          <div class="pt-4 border-t border-theme">
            <button
              @click="resetToDefaults"
              class="text-sm text-theme-muted hover:text-theme-primary transition-colors"
            >
              {{ t('settings.resetDefaults') }}
            </button>
          </div>
        </div>
      </section>

      <!-- Linked Person Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.linkedPerson') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary">
          <div v-if="currentPerson" class="flex items-start justify-between">
            <div>
              <p class="text-theme-primary font-medium">{{ getDisplayName(currentPerson) }}</p>
              <p v-if="currentPerson.birthDate" class="text-sm text-theme-muted">
                {{ t('settings.born') }} {{ currentPerson.birthDate }}
              </p>
            </div>
            <button
              @click="handleUnlinkPerson"
              class="text-sm text-red-400 hover:underline"
            >
              {{ t('settings.unlink') }}
            </button>
          </div>

          <div v-else-if="!isLinkingPerson">
            <p class="text-sm text-theme-muted mb-4">
              {{ t('settings.notLinkedDesc') }}
            </p>
            <button
              @click="isLinkingPerson = true"
              class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
            >
              {{ t('settings.linkToPerson') }}
            </button>
          </div>

          <PersonLinker
            v-else
            @linked="handlePersonLinked"
            @cancel="isLinkingPerson = false"
          />
        </div>
      </section>

      <!-- Family Access Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.familyAccess') }}</h2>

        <div v-if="userFamilies.length > 0" class="space-y-3">
          <div
            v-for="item in userFamilies"
            :key="item.access.id"
            class="p-4 border border-theme bg-theme-secondary"
          >
            <div class="flex items-start justify-between">
              <div>
                <p class="text-theme-primary font-medium">{{ item.family.name }}</p>
                <p class="text-sm text-theme-muted">
                  {{ t('settings.role') }} {{ roleLabels[item.access.role] }}
                </p>
              </div>

              <!-- Invite code generator for families user can invite to -->
              <InviteCodeGenerator
                v-if="canInviteToFamily(item.family.id!)"
                :familyId="item.family.id!"
                :familyName="item.family.name"
              />
            </div>
          </div>
        </div>

        <div v-else class="p-4 border border-theme bg-theme-secondary">
          <p class="text-sm text-theme-muted">{{ t('settings.noFamilyAccess') }}</p>
        </div>
      </section>

      <!-- Fix Family Tree Section -->
      <section v-if="currentPerson" class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.fixFamilyTree') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <div v-if="!familyTreeFixed">
            <p class="text-sm text-theme-muted mb-4">
              {{ t('settings.fixTreeDesc') }}
            </p>

            <div class="p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg mb-4">
              <p class="text-sm text-yellow-300">
                <strong>{{ t('settings.fixTreeNote') }}</strong> {{ t('settings.fixTreeWarning', { name: currentPerson.firstName }) }}
              </p>
            </div>

            <button
              @click="handleFixFamilyTree"
              :disabled="isFixingFamilyTree"
              class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {{ isFixingFamilyTree ? t('settings.fixing') : t('settings.fixMyTree') }}
            </button>
          </div>

          <div v-else class="text-sm text-green-400 flex items-center gap-2">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20 6L9 17l-5-5"/>
            </svg>
            <span>{{ t('settings.treeFixedMsg', { count: fixedPersonsCount }) }}</span>
          </div>
        </div>
      </section>

      <!-- Redeem Invite Code Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.redeemInvite') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <p class="text-sm text-theme-muted">
            {{ t('settings.inviteDesc') }}
          </p>

          <div class="flex gap-2">
            <input
              v-model="inviteCodeInput"
              type="text"
              placeholder="XXXXXXXX"
              maxlength="8"
              class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong uppercase tracking-wider"
            />
            <button
              @click="handleRedeemCode"
              :disabled="isRedeemingCode || !inviteCodeInput.trim()"
              class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {{ isRedeemingCode ? '...' : t('settings.redeem') }}
            </button>
          </div>

          <p v-if="inviteCodeError" class="text-sm text-red-400">{{ inviteCodeError }}</p>
          <p v-if="inviteCodeSuccess" class="text-sm text-green-400">
            {{ t('settings.codeRedeemed') }}
          </p>
        </div>
      </section>

      <!-- Import as Family Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.importExport') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <p class="text-sm text-theme-muted">
            {{ t('settings.importDesc') }}
          </p>

          <!-- File Selection -->
          <div v-if="!importFileData">
            <input
              ref="importFileInput"
              type="file"
              accept=".json"
              @change="handleImportFileSelect"
              class="hidden"
            />
            <button
              @click="importFileInput?.click()"
              class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
            >
              {{ t('settings.selectFile') }}
            </button>
          </div>

          <!-- Import Form (shown after file is loaded) -->
          <div v-else class="space-y-4">
            <div class="flex items-center gap-2 text-sm text-green-400">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              <span>{{ importFileName }} - {{ importFileData.persons.length }} persons, {{ importFileData.relationships.length }} relationships</span>
            </div>

            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('settings.familyNameLabel') }}</label>
              <input
                v-model="importAsFamilyName"
                type="text"
                placeholder="e.g., StankoviciMain"
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-theme-primary mb-2">{{ t('settings.descriptionOptional') }}</label>
              <textarea
                v-model="importAsFamilyDescription"
                rows="2"
                placeholder="Family description..."
                class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong resize-none"
              ></textarea>
            </div>

            <label class="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                v-model="importIncludePhotos"
                class="w-4 h-4 accent-cyan-500"
              />
              <div>
                <span class="text-sm text-theme-primary">{{ t('settings.includePhotos') }}</span>
                <p class="text-xs text-theme-muted">
                  {{ t('settings.photosCount', { count: importFileData.photos?.length || 0 }) }}
                </p>
              </div>
            </label>

            <div class="flex gap-2 pt-2">
              <button
                @click="handleImportAsFamily"
                :disabled="isImportingAsFamily || !importAsFamilyName.trim()"
                class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {{ isImportingAsFamily ? t('settings.importing') : t('settings.importBtn') }}
              </button>
              <button
                @click="cancelImportAsFamily"
                :disabled="isImportingAsFamily"
                class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
              >
                {{ t('settings.cancel') }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Grant Family Access Section -->
      <section v-if="familiesWithoutAccess.length > 0" class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.grantAccess') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <p class="text-sm text-theme-muted">
            {{ t('settings.grantAccessDesc') }}
          </p>

          <div class="flex gap-2">
            <select
              v-model="selectedFamilyIdForAccess"
              class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            >
              <option :value="null">{{ t('settings.selectFamily') }}</option>
              <option
                v-for="family in familiesWithoutAccess"
                :key="family.id"
                :value="family.id"
              >
                {{ family.name }}
              </option>
            </select>
            <button
              @click="handleGrantAccess"
              :disabled="isGrantingAccess || !selectedFamilyIdForAccess"
              class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {{ isGrantingAccess ? '...' : t('settings.grantAccess') }}
            </button>
          </div>
        </div>
      </section>

      <!-- Historical Families Section -->
      <section class="space-y-4">
        <h2 class="text-lg font-medium text-theme-primary">{{ t('settings.historicalFamilies') }}</h2>

        <div class="p-4 border border-theme bg-theme-secondary space-y-4">
          <p class="text-sm text-theme-muted">
            {{ t('settings.historicalDesc') }}
          </p>
          <ul class="text-sm text-theme-secondary list-disc list-inside space-y-1">
            <li>Nemanjić dynasty (1166-1371) - 17 persons</li>
            <li>Obrenović dynasty (1815-1903) - 12 persons</li>
            <li>Karađorđević dynasty (1804-1945) - 14 persons</li>
          </ul>

          <div v-if="seedingComplete" class="text-sm text-green-400">
            {{ t('settings.historicalLoadedMsg') }}
          </div>

          <button
            v-else
            @click="handleSeedHistoricalFamilies"
            :disabled="isSeedingHistorical"
            class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors disabled:opacity-50"
          >
            {{ isSeedingHistorical ? t('common.loading') : t('settings.loadHistorical') }}
          </button>
        </div>
      </section>

      <!-- Logout Section -->
      <section class="pt-4 border-t border-theme">
        <button
          @click="handleLogout"
          class="px-4 py-2 text-sm border border-red-500/50 text-red-400 hover:bg-red-500/10 transition-colors"
        >
          {{ t('settings.signOut') }}
        </button>
      </section>
    </div>
  </div>
</template>
