<script setup lang="ts">
import { ref, computed } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { usePermissions } from '../../composables/usePermissions'
import { inviteCodeRepository } from '../../db/repositories/InviteCodeRepository'
import type { InviteCode } from '../../types/user'

const props = defineProps<{
  familyId: number
  familyName: string
}>()

const { currentUser } = useAuth()
const { canGrantRoleInFamily } = usePermissions()

const isOpen = ref(false)
const isGenerating = ref(false)
const generatedCode = ref<InviteCode | null>(null)
const selectedRole = ref<'contributor' | 'viewer'>('contributor')
const copied = ref(false)

// Available roles based on user's permissions
const availableRoles = computed(() => {
  const roles: Array<{ value: 'contributor' | 'viewer'; label: string }> = []
  if (canGrantRoleInFamily(props.familyId, 'contributor')) {
    roles.push({ value: 'contributor', label: 'Contributor' })
  }
  if (canGrantRoleInFamily(props.familyId, 'viewer')) {
    roles.push({ value: 'viewer', label: 'Viewer' })
  }
  return roles
})

const generateCode = async () => {
  if (isGenerating.value || !currentUser.value?.id) return

  isGenerating.value = true
  generatedCode.value = null

  try {
    const invite = await inviteCodeRepository.create({
      familyId: props.familyId,
      createdBy: currentUser.value.id,
      role: selectedRole.value,
    })
    generatedCode.value = invite
  } catch (e) {
    console.error('Failed to generate invite code:', e)
  } finally {
    isGenerating.value = false
  }
}

const copyCode = async () => {
  if (!generatedCode.value) return

  try {
    await navigator.clipboard.writeText(generatedCode.value.code)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch (e) {
    console.error('Failed to copy code:', e)
  }
}

const close = () => {
  isOpen.value = false
  generatedCode.value = null
}
</script>

<template>
  <div class="relative">
    <button
      @click="isOpen = !isOpen"
      class="text-sm text-[var(--accent-text)] hover:underline"
    >
      Invite
    </button>

    <!-- Modal/Dropdown -->
    <div
      v-if="isOpen"
      class="absolute right-0 top-full mt-2 w-72 p-4 bg-theme-secondary border border-theme shadow-lg z-50"
    >
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-sm font-medium text-theme-primary">Generate Invite Code</h3>
        <button @click="close" class="text-theme-muted hover:text-theme-primary">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      <p class="text-xs text-theme-muted mb-4">
        Generate a code to invite someone to <strong>{{ familyName }}</strong>
      </p>

      <div v-if="!generatedCode" class="space-y-4">
        <div>
          <label class="block text-xs font-medium text-theme-primary mb-1">Role</label>
          <select
            v-model="selectedRole"
            class="w-full px-2 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
          >
            <option v-for="role in availableRoles" :key="role.value" :value="role.value">
              {{ role.label }}
            </option>
          </select>
        </div>

        <button
          @click="generateCode"
          :disabled="isGenerating"
          class="w-full px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {{ isGenerating ? 'Generating...' : 'Generate Code' }}
        </button>
      </div>

      <div v-else class="space-y-4">
        <div class="p-3 bg-theme-tertiary border border-theme text-center">
          <p class="text-xs text-theme-muted mb-1">Invite Code</p>
          <p class="text-xl font-mono tracking-widest text-theme-primary">
            {{ generatedCode.code }}
          </p>
        </div>

        <div class="flex gap-2">
          <button
            @click="copyCode"
            class="flex-1 px-3 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
          >
            {{ copied ? 'Copied!' : 'Copy Code' }}
          </button>
          <button
            @click="generatedCode = null"
            class="px-3 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
          >
            New
          </button>
        </div>

        <p class="text-xs text-theme-muted">
          Share this code with someone to let them join the family as a {{ selectedRole }}.
        </p>
      </div>
    </div>
  </div>
</template>
