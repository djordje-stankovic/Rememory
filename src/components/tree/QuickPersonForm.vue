<script setup lang="ts">
import { ref, computed, watch } from 'vue'

const props = defineProps<{
  visible: boolean
  firstName: string
  lastName: string
  gender: 'male' | 'female' | null
  birthName?: string
  firstNameNeedsReview?: boolean
  lastNameNeedsReview?: boolean
  genderNeedsReview?: boolean
  isLoading?: boolean
}>()

const emit = defineEmits<{
  (e: 'next', data: { firstName: string; lastName: string; gender: 'male' | 'female'; birthName: string }): void
  (e: 'cancel'): void
}>()

// Local editable copies
const localFirstName = ref(props.firstName)
const localLastName = ref(props.lastName)
const localGender = ref<'male' | 'female' | null>(props.gender)
const localBirthName = ref(props.birthName || props.lastName)

// Expanded field (only one at a time, default to birthName)
const expandedField = ref<'firstName' | 'lastName' | 'gender' | 'birthName' | null>('birthName')

// Processing complete flag - only show review badges after loading finishes
const processingComplete = ref(false)

// Watch for loading to complete
watch(() => props.isLoading, (loading, wasLoading) => {
  if (wasLoading && !loading) {
    processingComplete.value = true
  }
})

// Computed: should show review badge (only after processing AND if needs review)
const showFirstNameReview = computed(() =>
  processingComplete.value && props.firstNameNeedsReview
)
const showLastNameReview = computed(() =>
  processingComplete.value && props.lastNameNeedsReview
)
const showGenderReview = computed(() =>
  processingComplete.value && props.genderNeedsReview
)
// Birth name: for females, always show ? after processing to confirm maiden name
const showBirthNameReview = computed(() =>
  processingComplete.value && localGender.value === 'female'
)

// Update local values when props change (from LLM)
watch(() => props.firstName, (val) => {
  if (val && val !== localFirstName.value) {
    localFirstName.value = val
  }
})
watch(() => props.lastName, (val) => {
  if (val && val !== localLastName.value) {
    localLastName.value = val
    // Update birth name based on gender
    updateBirthNameFromLastName(val)
  }
})
watch(() => props.gender, (val) => {
  if (val && val !== localGender.value) {
    localGender.value = val
    // Re-evaluate birth name when gender changes
    updateBirthNameFromLastName(localLastName.value)
  }
})

function updateBirthNameFromLastName(lastName: string) {
  // For males: always use last name
  // For females: use last name but they'll see ? flag to confirm
  if (lastName) {
    localBirthName.value = lastName
  }
}

// Reset when becoming visible
watch(() => props.visible, (visible) => {
  if (visible) {
    localFirstName.value = props.firstName
    localLastName.value = props.lastName
    localGender.value = props.gender
    localBirthName.value = props.birthName || props.lastName
    expandedField.value = 'birthName'
    processingComplete.value = false
  }
})

function toggleField(field: 'firstName' | 'lastName' | 'gender' | 'birthName') {
  expandedField.value = expandedField.value === field ? null : field
}

function selectGender(gender: 'male' | 'female') {
  localGender.value = gender
  // Update birth name based on new gender selection
  updateBirthNameFromLastName(localLastName.value)
  expandedField.value = 'birthName'
}

const canProceed = computed(() => {
  return localFirstName.value && localLastName.value && localGender.value && localBirthName.value
})

function handleNext() {
  if (!canProceed.value) return
  emit('next', {
    firstName: localFirstName.value,
    lastName: localLastName.value,
    gender: localGender.value!,
    birthName: localBirthName.value
  })
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (canProceed.value) {
      handleNext()
    }
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="visible" class="quick-form-overlay">
        <div class="quick-form-card">
          <div class="quick-form-header">
            <h3>Add Person</h3>
            <div v-if="isLoading" class="loading-indicator">
              <svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity="0.25"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
              </svg>
            </div>
            <button @click="emit('cancel')" class="close-btn">&times;</button>
          </div>

          <div class="quick-form-fields">
            <!-- First Name -->
            <div class="field" :class="{ expanded: expandedField === 'firstName', 'needs-review': showFirstNameReview }" @click="toggleField('firstName')">
              <div class="field-header">
                <span class="field-label">First Name</span>
                <span v-if="showFirstNameReview && expandedField !== 'firstName'" class="review-badge">?</span>
                <span v-if="expandedField !== 'firstName'" class="field-value">{{ localFirstName || '—' }}</span>
              </div>
              <div v-if="expandedField === 'firstName'" class="field-input" @click.stop>
                <input
                  v-model="localFirstName"
                  type="text"
                  placeholder="First name"
                  @keydown="handleKeydown"
                  autofocus
                />
              </div>
            </div>

            <!-- Last Name -->
            <div class="field" :class="{ expanded: expandedField === 'lastName', 'needs-review': showLastNameReview }" @click="toggleField('lastName')">
              <div class="field-header">
                <span class="field-label">Last Name</span>
                <span v-if="showLastNameReview && expandedField !== 'lastName'" class="review-badge">?</span>
                <span v-if="expandedField !== 'lastName'" class="field-value">{{ localLastName || '—' }}</span>
              </div>
              <div v-if="expandedField === 'lastName'" class="field-input" @click.stop>
                <input
                  v-model="localLastName"
                  type="text"
                  placeholder="Last name"
                  @keydown="handleKeydown"
                />
              </div>
            </div>

            <!-- Gender -->
            <div class="field" :class="{ expanded: expandedField === 'gender', 'needs-review': showGenderReview }" @click="toggleField('gender')">
              <div class="field-header">
                <span class="field-label">Gender</span>
                <span v-if="showGenderReview && expandedField !== 'gender'" class="review-badge">?</span>
                <span v-if="expandedField !== 'gender'" class="field-value">{{ localGender === 'male' ? 'Male' : localGender === 'female' ? 'Female' : '—' }}</span>
              </div>
              <div v-if="expandedField === 'gender'" class="field-input" @click.stop>
                <div class="gender-buttons">
                  <button @click="selectGender('male')" :class="{ selected: localGender === 'male' }">Male</button>
                  <button @click="selectGender('female')" :class="{ selected: localGender === 'female' }">Female</button>
                </div>
              </div>
            </div>

            <!-- Birth Name -->
            <div class="field" :class="{ expanded: expandedField === 'birthName', 'needs-review': showBirthNameReview }" @click="toggleField('birthName')">
              <div class="field-header">
                <span class="field-label">Birth Name</span>
                <span v-if="showBirthNameReview && expandedField !== 'birthName'" class="review-badge">?</span>
                <span v-if="expandedField !== 'birthName'" class="field-value">{{ localBirthName || '—' }}</span>
              </div>
              <div v-if="expandedField === 'birthName'" class="field-input" @click.stop>
                <input
                  v-model="localBirthName"
                  type="text"
                  placeholder="Birth family name"
                  @keydown="handleKeydown"
                />
              </div>
            </div>
          </div>

          <div class="quick-form-footer">
            <button @click="emit('cancel')" class="btn-cancel">Cancel</button>
            <button @click="handleNext" :disabled="!canProceed" class="btn-confirm">
              Next Step
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.quick-form-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.quick-form-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  width: 340px;
  max-width: 90vw;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.quick-form-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-color);
}

.quick-form-header h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  flex: 1;
}

.loading-indicator {
  color: var(--accent-bg);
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

.quick-form-fields {
  padding: 4px 0;
}

.field {
  border-bottom: 1px solid var(--border-color);
  cursor: pointer;
  transition: background 0.15s;
}

.field:last-child {
  border-bottom: none;
}

.field:hover {
  background: var(--bg-tertiary);
}

.field.expanded {
  background: var(--bg-tertiary);
}

.field.needs-review .field-header {
  background: rgba(234, 179, 8, 0.08);
}

.field-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
}

.field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  min-width: 70px;
}

.field-value {
  font-size: 13px;
  color: var(--text-primary);
  flex: 1;
  text-align: right;
}

.review-badge {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgb(234, 179, 8);
  color: #000;
  font-size: 11px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.field-input {
  padding: 0 16px 12px 16px;
}

.field-input input {
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-primary);
  color: var(--text-primary);
  outline: none;
}

.field-input input:focus {
  border-color: var(--accent-bg);
  box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.15);
}

.gender-buttons {
  display: flex;
  gap: 8px;
}

.gender-buttons button {
  flex: 1;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-primary);
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.15s;
}

.gender-buttons button:hover {
  border-color: var(--accent-bg);
}

.gender-buttons button.selected {
  background: var(--accent-bg);
  border-color: var(--accent-bg);
  color: white;
}

.quick-form-footer {
  display: flex;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-primary);
}

.btn-cancel, .btn-confirm {
  flex: 1;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 500;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-cancel {
  border: 1px solid var(--border-color);
  background: transparent;
  color: var(--text-secondary);
}

.btn-cancel:hover {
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

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
