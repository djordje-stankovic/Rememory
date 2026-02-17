<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { documentRepository } from '../../db/repositories/DocumentRepository'
import { personRepository } from '../../db/repositories/PersonRepository'
import { formatDateForInput, parseDateInput } from '../../utils/dateUtils'
import type { Document, Person, DocumentType } from '../../types'
import { documentTypeLabels, getDisplayName } from '../../types'

const props = defineProps<{
  document?: Document
}>()

const emit = defineEmits<{
  close: []
  saved: [id: number]
}>()

// Form state
const title = ref('')
const type = ref<DocumentType>('other')
const dateInput = ref('')
const dateApproximate = ref(false)
const yearOnly = ref(false)
const familyName = ref('')
const content = ref('')
const selectedPersonIds = ref<number[]>([])
const selectedFile = ref<File | null>(null)
const existingFileBlob = ref<Blob | null>(null)
const removeExistingFile = ref(false)

// Data
const persons = ref<Person[]>([])
const isSaving = ref(false)

// Is edit mode
const isEditMode = computed(() => !!props.document)

// Document type options
const documentTypes = Object.entries(documentTypeLabels) as [DocumentType, string][]

// Load persons on mount
onMounted(async () => {
  persons.value = await personRepository.getAll()

  // Populate form if editing
  if (props.document) {
    title.value = props.document.title
    type.value = props.document.type
    dateInput.value = props.document.date ? formatDateForInput(props.document.date) : ''
    dateApproximate.value = props.document.dateApproximate ?? false
    yearOnly.value = props.document.yearOnly ?? false
    familyName.value = props.document.familyName ?? ''
    content.value = props.document.content ?? ''
    selectedPersonIds.value = [...props.document.personIds]
    existingFileBlob.value = props.document.fileBlob ?? null
  }
})

// Handle file selection
const handleFileSelect = (e: Event) => {
  const target = e.target as HTMLInputElement
  if (target.files && target.files.length > 0) {
    selectedFile.value = target.files[0]
    removeExistingFile.value = false
  }
}

// Remove selected file
const clearFile = () => {
  selectedFile.value = null
  removeExistingFile.value = true
}

// Toggle person selection
const togglePerson = (personId: number) => {
  const index = selectedPersonIds.value.indexOf(personId)
  if (index === -1) {
    selectedPersonIds.value.push(personId)
  } else {
    selectedPersonIds.value.splice(index, 1)
  }
}

// Check if person is selected
const isPersonSelected = (personId: number) => {
  return selectedPersonIds.value.includes(personId)
}

// Create thumbnail for image files
const createThumbnail = async (file: File): Promise<Blob | undefined> => {
  if (!file.type.startsWith('image/')) return undefined

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const maxSize = 200
      let width = img.width
      let height = img.height

      if (width > height) {
        if (width > maxSize) {
          height = (height * maxSize) / width
          width = maxSize
        }
      } else {
        if (height > maxSize) {
          width = (width * maxSize) / height
          height = maxSize
        }
      }

      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/jpeg', 0.8)
    }
    img.src = URL.createObjectURL(file)
  })
}

// Save document
const saveDocument = async () => {
  if (!title.value.trim()) {
    alert('Title is required')
    return
  }

  isSaving.value = true

  try {
    // Prepare file blob
    let fileBlob: Blob | undefined = undefined
    let thumbnailBlob: Blob | undefined = undefined

    if (selectedFile.value) {
      fileBlob = selectedFile.value
      thumbnailBlob = await createThumbnail(selectedFile.value)
    } else if (existingFileBlob.value && !removeExistingFile.value) {
      fileBlob = existingFileBlob.value
      thumbnailBlob = props.document?.thumbnailBlob
    }

    // Parse date
    const parsedDate = yearOnly.value
      ? parseDateInput(dateInput.value, true)
      : parseDateInput(dateInput.value)

    // Build document data - ensure personIds is always an array
    const docData: Omit<Document, 'id' | 'createdAt' | 'updatedAt'> = {
      title: title.value.trim(),
      type: type.value,
      personIds: [...selectedPersonIds.value], // Ensure it's a fresh array
    }

    // Add optional fields only if they have values
    if (parsedDate) docData.date = parsedDate
    if (dateApproximate.value) docData.dateApproximate = true
    if (yearOnly.value) docData.yearOnly = true
    if (familyName.value.trim()) docData.familyName = familyName.value.trim()
    if (content.value.trim()) docData.content = content.value.trim()
    if (fileBlob) docData.fileBlob = fileBlob
    if (thumbnailBlob) docData.thumbnailBlob = thumbnailBlob

    let savedId: number

    if (isEditMode.value && props.document?.id) {
      await documentRepository.update(props.document.id, docData)
      savedId = props.document.id
    } else {
      savedId = await documentRepository.create(docData)
    }

    emit('saved', savedId)
  } catch (error: unknown) {
    console.error('Error saving document:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    alert(`Error saving document: ${message}. Try refreshing the page to upgrade the database.`)
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="emit('close')"
    >
      <div class="bg-theme-secondary border border-theme max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <!-- Header -->
        <div class="sticky top-0 bg-theme-secondary border-b border-theme px-4 py-3 flex items-center justify-between">
          <h2 class="text-lg font-serif font-semibold text-theme-primary">
            {{ isEditMode ? 'Edit Document' : 'Add Document' }}
          </h2>
          <button
            @click="emit('close')"
            class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Form -->
        <form @submit.prevent="saveDocument" class="p-4 space-y-4">
          <!-- Title -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">
              Title <span class="text-red-400">*</span>
            </label>
            <input
              v-model="title"
              type="text"
              required
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
              placeholder="Document title"
            />
          </div>

          <!-- Type -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">Type</label>
            <select
              v-model="type"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none"
            >
              <option v-for="[typeValue, label] in documentTypes" :key="typeValue" :value="typeValue">
                {{ label }}
              </option>
            </select>
          </div>

          <!-- Date -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">Date</label>
            <div class="flex items-center gap-4">
              <input
                v-model="dateInput"
                :type="yearOnly ? 'number' : 'date'"
                :placeholder="yearOnly ? 'YYYY' : ''"
                :min="yearOnly ? 1800 : undefined"
                :max="yearOnly ? 2100 : undefined"
                class="flex-1 px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none"
              />
            </div>
            <div class="flex items-center gap-4 mt-2">
              <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                <input
                  v-model="dateApproximate"
                  type="checkbox"
                  class="accent-[var(--accent-bg)]"
                />
                Approximate
              </label>
              <label class="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                <input
                  v-model="yearOnly"
                  type="checkbox"
                  class="accent-[var(--accent-bg)]"
                />
                Year only
              </label>
            </div>
          </div>

          <!-- Linked Persons -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">Linked Persons</label>
            <div class="border border-theme bg-theme-tertiary p-2 max-h-40 overflow-y-auto">
              <div v-if="persons.length === 0" class="text-sm text-theme-muted py-2 text-center">
                No persons available
              </div>
              <div v-else class="space-y-1">
                <label
                  v-for="person in persons"
                  :key="person.id"
                  class="flex items-center gap-2 px-2 py-1 hover:bg-theme-secondary cursor-pointer rounded text-sm text-theme-secondary"
                >
                  <input
                    type="checkbox"
                    :checked="isPersonSelected(person.id!)"
                    @change="togglePerson(person.id!)"
                    class="accent-[var(--accent-bg)]"
                  />
                  {{ getDisplayName(person) }}
                </label>
              </div>
            </div>
            <p v-if="selectedPersonIds.length > 0" class="text-xs text-theme-muted mt-1">
              {{ selectedPersonIds.length }} person(s) selected
            </p>
          </div>

          <!-- Family Name -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">Family (optional)</label>
            <input
              v-model="familyName"
              type="text"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none"
              placeholder="e.g., Petrovic"
            />
          </div>

          <!-- File Upload -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">File (optional)</label>
            <div v-if="(existingFileBlob && !removeExistingFile) || selectedFile" class="flex items-center gap-2 mb-2">
              <span class="text-sm text-theme-primary">
                {{ selectedFile ? selectedFile.name : 'Existing file' }}
              </span>
              <button
                type="button"
                @click="clearFile"
                class="text-xs text-red-400 hover:text-red-300"
              >
                Remove
              </button>
            </div>
            <label
              class="block border-2 border-dashed border-theme hover:border-theme-strong p-4 text-center cursor-pointer transition-colors"
            >
              <input
                type="file"
                class="hidden"
                accept="image/*,.pdf"
                @change="handleFileSelect"
              />
              <svg xmlns="http://www.w3.org/2000/svg" class="w-8 h-8 mx-auto text-theme-muted mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <span class="text-sm text-theme-muted">Click or drop file (image or PDF)</span>
            </label>
          </div>

          <!-- Content -->
          <div>
            <label class="block text-sm text-theme-secondary mb-1">Content (optional)</label>
            <textarea
              v-model="content"
              rows="4"
              class="w-full px-3 py-2 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none resize-none"
              placeholder="Document text content..."
            ></textarea>
          </div>

          <!-- Actions -->
          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              @click="emit('close')"
              class="px-4 py-2 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isSaving"
              class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {{ isSaving ? 'Saving...' : (isEditMode ? 'Save Changes' : 'Add Document') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
