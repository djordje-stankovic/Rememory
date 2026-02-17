<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { personRepository } from '../db/repositories/PersonRepository'
import { inviteCodeRepository } from '../db/repositories/InviteCodeRepository'
import type { Person, Family } from '../types'
import { getDisplayName } from '../types'

const router = useRouter()
const route = useRoute()
const { register, isLoggedIn } = useAuth()

// Redirect if already logged in
if (isLoggedIn.value) {
  router.replace('/')
}

// Wizard steps: 1=Account, 2=Person Link, 3=Invite Code
const currentStep = ref(1)
const totalSteps = 3

// Form data
const form = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  firstName: '',
  lastName: '',
  gender: '' as '' | 'male' | 'female',
  birthDate: '',
  birthPlace: '',
  personId: undefined as number | undefined,
  inviteCode: '',
})

// Person search state
const allPersons = ref<Person[]>([])
const personSearch = ref('')
const selectedPerson = ref<Person | null>(null)
const linkOption = ref<'existing' | 'skip'>('skip')

// Invite code state
const inviteCodeFamily = ref<Family | null>(null)
const inviteCodeError = ref<string | null>(null)
const isValidatingCode = ref(false)

// Form state
const isLoading = ref(false)
const error = ref<string | null>(null)

// Load persons for search
onMounted(async () => {
  allPersons.value = await personRepository.getAll()

  // Check for invite code in URL
  if (route.query.code) {
    form.inviteCode = route.query.code as string
    await validateInviteCode()
  }
})

// Filter persons for search
const filteredPersons = computed(() => {
  if (!personSearch.value.trim()) return []
  const search = personSearch.value.toLowerCase()
  return allPersons.value
    .filter((p) => getDisplayName(p).toLowerCase().includes(search))
    .slice(0, 10)
})

// Validation
const canProceedStep1 = computed(() => {
  return (
    form.email.trim().length > 0 &&
    form.password.length >= 6 &&
    form.password === form.confirmPassword &&
    form.firstName.trim().length > 0 &&
    form.lastName.trim().length > 0 &&
    (form.gender === 'male' || form.gender === 'female')
  )
})

const canProceedStep2 = computed(() => {
  return linkOption.value === 'skip' || (linkOption.value === 'existing' && selectedPerson.value)
})

// Navigation
const nextStep = () => {
  if (currentStep.value < totalSteps) {
    currentStep.value++
  }
}

const prevStep = () => {
  if (currentStep.value > 1) {
    currentStep.value--
  }
}

// Person selection
const selectPerson = (person: Person) => {
  selectedPerson.value = person
  form.personId = person.id
  personSearch.value = ''
}

const clearSelectedPerson = () => {
  selectedPerson.value = null
  form.personId = undefined
}

// Invite code validation
const validateInviteCode = async () => {
  if (!form.inviteCode.trim()) {
    inviteCodeFamily.value = null
    inviteCodeError.value = null
    return
  }

  isValidatingCode.value = true
  inviteCodeError.value = null

  try {
    const result = await inviteCodeRepository.validate(form.inviteCode)
    if (result.valid && result.family) {
      inviteCodeFamily.value = result.family
    } else {
      inviteCodeFamily.value = null
      inviteCodeError.value = result.error || 'Invalid code'
    }
  } catch (e) {
    inviteCodeError.value = 'Failed to validate code'
  } finally {
    isValidatingCode.value = false
  }
}

// Submit registration
const handleSubmit = async () => {
  if (isLoading.value) return

  error.value = null
  isLoading.value = true

  try {
    const result = await register({
      email: form.email,
      password: form.password,
      firstName: form.firstName,
      lastName: form.lastName,
      gender: form.gender as 'male' | 'female',
      birthDate: form.birthDate || undefined,
      birthPlace: form.birthPlace || undefined,
      personId: form.personId,
      inviteCode: form.inviteCode || undefined,
    })

    if (result.success) {
      router.push('/')
    } else {
      error.value = result.error || 'Registration failed'
    }
  } catch (e) {
    error.value = 'An unexpected error occurred'
  } finally {
    isLoading.value = false
  }
}

const stepTitles = ['Create Account', 'Link to Family Tree', 'Invite Code']
</script>

<template>
  <div class="min-h-screen bg-theme-primary">
    <!-- Header -->
    <header class="border-b border-theme bg-theme-secondary">
      <div class="max-w-xl mx-auto px-6 py-4 flex items-center justify-between">
        <router-link to="/" class="text-xl font-serif font-semibold text-theme-primary">
          rememory
        </router-link>
        <router-link
          to="/login"
          class="text-sm text-theme-muted hover:text-theme-primary transition-colors"
        >
          Sign in instead
        </router-link>
      </div>
    </header>

    <!-- Progress bar -->
    <div class="max-w-xl mx-auto px-6 pt-6">
      <div class="flex items-center gap-1">
        <template v-for="step in totalSteps" :key="step">
          <div
            :class="step <= currentStep ? 'bg-[var(--accent-bg)]' : 'bg-theme-tertiary'"
            class="h-1 flex-1 transition-colors"
          />
        </template>
      </div>
      <div class="flex items-center justify-between mt-2">
        <p class="text-xs text-theme-muted">
          Step {{ currentStep }} of {{ totalSteps }}: {{ stepTitles[currentStep - 1] }}
        </p>
        <p v-if="currentStep > 1" class="text-xs text-theme-muted">Optional</p>
      </div>
    </div>

    <!-- Step content -->
    <div class="max-w-xl mx-auto px-6 py-8">
      <!-- Error message -->
      <div
        v-if="error"
        class="mb-6 p-3 text-sm bg-red-500/10 border border-red-500/30 text-red-400"
      >
        {{ error }}
      </div>

      <!-- Step 1: Account Info -->
      <div v-if="currentStep === 1" class="space-y-6">
        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">
            Email <span class="text-red-400">*</span>
          </label>
          <input
            v-model="form.email"
            type="email"
            required
            autocomplete="email"
            placeholder="you@example.com"
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
          />
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">
              First Name <span class="text-red-400">*</span>
            </label>
            <input
              v-model="form.firstName"
              type="text"
              required
              placeholder="First name"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">
              Last Name <span class="text-red-400">*</span>
            </label>
            <input
              v-model="form.lastName"
              type="text"
              required
              placeholder="Last name"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">
            Gender <span class="text-red-400">*</span>
          </label>
          <div class="flex gap-4">
            <label class="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                v-model="form.gender"
                value="male"
                class="accent-[var(--accent-bg)]"
              />
              <span class="text-sm text-theme-primary">Male</span>
            </label>
            <label class="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                v-model="form.gender"
                value="female"
                class="accent-[var(--accent-bg)]"
              />
              <span class="text-sm text-theme-primary">Female</span>
            </label>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">
              Date of Birth
            </label>
            <input
              v-model="form.birthDate"
              type="date"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">
              Place of Birth
            </label>
            <input
              v-model="form.birthPlace"
              type="text"
              placeholder="City, Country"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">
            Password <span class="text-red-400">*</span>
          </label>
          <input
            v-model="form.password"
            type="password"
            required
            autocomplete="new-password"
            placeholder="At least 6 characters"
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
          />
          <p v-if="form.password && form.password.length < 6" class="text-xs text-red-400 mt-1">
            Password must be at least 6 characters
          </p>
        </div>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">
            Confirm Password <span class="text-red-400">*</span>
          </label>
          <input
            v-model="form.confirmPassword"
            type="password"
            required
            autocomplete="new-password"
            placeholder="Confirm your password"
            class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
          />
          <p
            v-if="form.confirmPassword && form.password !== form.confirmPassword"
            class="text-xs text-red-400 mt-1"
          >
            Passwords do not match
          </p>
        </div>
      </div>

      <!-- Step 2: Person Link -->
      <div v-if="currentStep === 2" class="space-y-6">
        <p class="text-sm text-theme-muted">
          Link your account to a person in the family tree to automatically gain access to their
          family and parents' families.
        </p>

        <div class="space-y-3">
          <label class="flex items-center gap-3 p-3 border border-theme bg-theme-tertiary cursor-pointer">
            <input
              type="radio"
              v-model="linkOption"
              value="skip"
              class="accent-[var(--accent-bg)]"
              @change="clearSelectedPerson"
            />
            <div>
              <p class="text-sm font-medium text-theme-primary">Skip for now</p>
              <p class="text-xs text-theme-muted">You can link later from settings</p>
            </div>
          </label>

          <label class="flex items-center gap-3 p-3 border border-theme bg-theme-tertiary cursor-pointer">
            <input
              type="radio"
              v-model="linkOption"
              value="existing"
              class="accent-[var(--accent-bg)]"
            />
            <div>
              <p class="text-sm font-medium text-theme-primary">Link to existing person</p>
              <p class="text-xs text-theme-muted">Find yourself in the family tree</p>
            </div>
          </label>
        </div>

        <!-- Person search (shown when linking to existing) -->
        <div v-if="linkOption === 'existing'" class="space-y-4">
          <div v-if="selectedPerson" class="p-4 border border-[var(--accent-bg)] bg-theme-tertiary">
            <div class="flex items-center justify-between">
              <div>
                <p class="text-sm font-medium text-theme-primary">
                  {{ getDisplayName(selectedPerson) }}
                </p>
                <p v-if="selectedPerson.birthDate" class="text-xs text-theme-muted">
                  Born {{ selectedPerson.birthDate }}
                </p>
              </div>
              <button
                @click="clearSelectedPerson"
                class="text-theme-muted hover:text-red-400 transition-colors"
              >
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
          </div>

          <div v-else>
            <input
              v-model="personSearch"
              type="text"
              placeholder="Search for your name..."
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong"
            />

            <div v-if="filteredPersons.length > 0" class="mt-2 border border-theme max-h-48 overflow-y-auto">
              <div
                v-for="person in filteredPersons"
                :key="person.id"
                @click="selectPerson(person)"
                class="px-3 py-2 text-sm text-theme-primary hover:bg-theme-tertiary cursor-pointer border-b border-theme last:border-b-0"
              >
                <p class="font-medium">{{ getDisplayName(person) }}</p>
                <p v-if="person.birthDate" class="text-xs text-theme-muted">
                  Born {{ person.birthDate }}
                </p>
              </div>
            </div>
            <p v-else-if="personSearch.length > 0" class="mt-2 text-xs text-theme-muted">
              No matching persons found
            </p>
          </div>
        </div>
      </div>

      <!-- Step 3: Invite Code -->
      <div v-if="currentStep === 3" class="space-y-6">
        <p class="text-sm text-theme-muted">
          If you have an invite code, enter it here to gain access to a family.
        </p>

        <div>
          <label class="block text-sm font-medium text-theme-primary mb-2">Invite Code</label>
          <div class="flex gap-2">
            <input
              v-model="form.inviteCode"
              type="text"
              placeholder="XXXXXXXX"
              maxlength="8"
              class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted focus:outline-none focus:border-theme-strong uppercase tracking-wider"
              @blur="validateInviteCode"
            />
            <button
              @click="validateInviteCode"
              :disabled="isValidatingCode || !form.inviteCode.trim()"
              class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors disabled:opacity-50"
            >
              {{ isValidatingCode ? '...' : 'Validate' }}
            </button>
          </div>

          <div v-if="inviteCodeFamily" class="mt-2 p-3 border border-green-500/30 bg-green-500/10">
            <p class="text-sm text-green-400">
              Valid code for family: <strong>{{ inviteCodeFamily.name }}</strong>
            </p>
          </div>

          <p v-if="inviteCodeError" class="text-xs text-red-400 mt-1">
            {{ inviteCodeError }}
          </p>
        </div>

        <p class="text-xs text-theme-muted">
          You can skip this step and redeem invite codes later from settings.
        </p>
      </div>
    </div>

    <!-- Navigation buttons -->
    <div class="max-w-xl mx-auto px-6 py-6 border-t border-theme">
      <div class="flex justify-between">
        <button
          v-if="currentStep > 1"
          @click="prevStep"
          class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
        >
          Back
        </button>
        <div v-else></div>

        <div class="flex gap-3">
          <button
            v-if="currentStep === totalSteps"
            @click="handleSubmit"
            :disabled="isLoading"
            class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {{ isLoading ? 'Creating account...' : 'Create Account' }}
          </button>
          <button
            v-else
            @click="nextStep"
            :disabled="(currentStep === 1 && !canProceedStep1) || (currentStep === 2 && !canProceedStep2)"
            class="px-6 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
