<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useContributeImage } from '../../composables/useContributeImage'
import { useToastStore } from '../../stores/toastStore'
import ContributeDropZone from './ContributeDropZone.vue'
import ContributeAnalyzing from './ContributeAnalyzing.vue'
import ContributeForm from './ContributeForm.vue'

const props = defineProps<{
  show: boolean
  initialPersonId?: number // Person we're adding photo for (will be pre-selected)
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  saved: [photoId: number]
}>()

const toast = useToastStore()

const {
  state,
  persons,
  families,
  derivedFamilies,
  treePersonIds,
  hasAnchor,
  getPlaceholder,
  handleFile,
  skipAnalysis,
  setFaceAssignment,
  addManualTag,
  removeManualTag,
  removeFace,
  rotateImage,
  save,
  reset,
  setInitialPerson,
} = useContributeImage()

const placeholder = ref(getPlaceholder())

// Handle close
const close = () => {
  reset()
  placeholder.value = getPlaceholder()
  emit('update:show', false)
}

// Handle save
const handleSave = async () => {
  const photoId = await save()
  if (photoId) {
    toast.success('Photo saved successfully')
    emit('saved', photoId)
    close()
  }
}

// Handle escape key
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.show && !state.isSubmitting) {
    close()
  }
}

// Reset when modal is shown
watch(() => props.show, (newVal) => {
  if (newVal) {
    reset()
    placeholder.value = getPlaceholder()
    // Set initial person if provided (for pre-selecting in face tags)
    if (props.initialPersonId) {
      setInitialPerson(props.initialPersonId)
    }
  }
})

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})

// Update form data handler
const updateFormData = (data: typeof state.formData) => {
  state.formData = data
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div
        v-if="show"
        class="fixed inset-0 z-[2000] flex items-center justify-center"
      >
        <!-- Backdrop -->
        <div
          class="absolute inset-0 bg-black/60 backdrop-blur-sm"
          @click="close"
        />

        <!-- Modal -->
        <div
          class="relative w-[90vw] h-[85vh] max-w-5xl bg-theme-secondary border border-theme shadow-2xl flex flex-col overflow-hidden rounded-2xl"
        >
          <!-- Header -->
          <div class="flex items-center justify-between px-6 py-4 border-b border-theme flex-shrink-0">
            <h2
              class="text-xl text-theme-primary"
              style="font-family: 'Libre Baskerville', serif;"
            >
              Contribute image
            </h2>

            <!-- Close button -->
            <button
              @click="close"
              :disabled="state.isSubmitting"
              class="p-1 text-theme-muted hover:text-theme-primary transition-colors disabled:opacity-50"
              title="Close (Escape)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Content area -->
          <div class="flex-1 overflow-hidden">
            <!-- State: Drop Zone -->
            <ContributeDropZone
              v-if="state.currentState === 'dropZone'"
              @file-selected="handleFile"
            />

            <!-- State: Analyzing -->
            <ContributeAnalyzing
              v-else-if="state.currentState === 'analyzing'"
              :preview-url="state.previewUrl!"
              :loading-progress="state.loadingProgress"
              @skip="skipAnalysis"
            />

            <!-- State: Form -->
            <ContributeForm
              v-else-if="state.currentState === 'form'"
              :preview-url="state.previewUrl!"
              :detected-faces="state.detectedFaces"
              :face-assignments="state.faceAssignments"
              :manual-tags="state.manualTags"
              :form-data="state.formData"
              :persons="persons"
              :families="families"
              :derived-families="derivedFamilies"
              :tree-person-ids="treePersonIds"
              :placeholder="placeholder"
              :is-submitting="state.isSubmitting"
              :error="state.error"
              :has-anchor="hasAnchor"
              @update:form-data="updateFormData"
              @update:face-assignment="setFaceAssignment"
              @add-manual-tag="(personId, box) => addManualTag(personId, box)"
              @remove-manual-tag="removeManualTag"
              @remove-face="removeFace"
              @rotate="rotateImage"
              @change-image="reset"
              @save="handleSave"
              @cancel="close"
            />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
