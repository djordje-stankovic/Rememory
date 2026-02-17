<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { documentRepository } from '../../db/repositories/DocumentRepository'
import { formatFullDate } from '../../utils/dateUtils'
import DocumentFormModal from './DocumentFormModal.vue'
import type { Document, Person } from '../../types'
import { documentTypeLabels, getDisplayName } from '../../types'

const props = defineProps<{
  documentId: number
}>()

const emit = defineEmits<{
  close: []
  personClick: [personId: number]
  deleted: []
}>()

// Data
const document = ref<Document | null>(null)
const linkedPersons = ref<Person[]>([])
const isLoading = ref(true)
const showEditModal = ref(false)
const fileUrl = ref<string | null>(null)

// Load document
const loadDocument = async () => {
  isLoading.value = true

  const result = await documentRepository.getWithPersons(props.documentId)
  if (!result) {
    emit('close')
    return
  }

  document.value = result.document
  linkedPersons.value = result.persons

  // Create file URL if document has a file
  if (fileUrl.value) {
    URL.revokeObjectURL(fileUrl.value)
    fileUrl.value = null
  }
  if (document.value.fileBlob) {
    fileUrl.value = URL.createObjectURL(document.value.fileBlob)
  }

  isLoading.value = false
}

// Delete document
const deleteDocument = async () => {
  if (!document.value?.id) return
  if (!confirm(`Delete "${document.value.title}"? This cannot be undone.`)) return

  await documentRepository.delete(document.value.id)
  emit('deleted')
  emit('close')
}

// Navigate to person (emit event instead of router push)
const goToPerson = (personId: number) => {
  emit('personClick', personId)
}

// Check if file is an image
const isImage = computed(() => {
  if (!document.value?.fileBlob) return false
  return document.value.fileBlob.type.startsWith('image/')
})

// Check if file is a PDF
const isPdf = computed(() => {
  if (!document.value?.fileBlob) return false
  return document.value.fileBlob.type === 'application/pdf'
})

// Download file
const downloadFile = () => {
  if (!fileUrl.value || !document.value) return
  const a = window.document.createElement('a')
  a.href = fileUrl.value
  a.download = document.value.title
  a.click()
}

// Handle escape key
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && !showEditModal.value) {
    emit('close')
  }
}

// Watch for document ID changes
watch(() => props.documentId, loadDocument)

onMounted(() => {
  loadDocument()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (fileUrl.value) {
    URL.revokeObjectURL(fileUrl.value)
  }
})
</script>

<template>
  <div
    class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
    @click.self="emit('close')"
  >
    <div class="bg-theme-secondary border border-theme w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl">
      <!-- Header -->
      <header class="flex-shrink-0 border-b border-theme px-4 py-3 flex items-center justify-between">
        <span class="text-sm text-theme-muted">Document</span>
        <div class="flex items-center gap-2">
          <button
            v-if="document"
            @click="showEditModal = true"
            class="px-2 py-1 text-xs border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
          >
            Edit
          </button>
          <button
            v-if="document"
            @click="deleteDocument"
            class="px-2 py-1 text-xs text-red-400 hover:text-red-300 transition-colors"
          >
            Delete
          </button>
          <button
            @click="emit('close')"
            class="p-1 text-theme-muted hover:text-theme-primary transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      <!-- Loading -->
      <div v-if="isLoading" class="flex-1 flex items-center justify-center py-12">
        <p class="text-theme-muted">Loading...</p>
      </div>

      <!-- Document Content -->
      <div v-else-if="document" class="flex-1 overflow-y-auto p-4">
        <!-- Title -->
        <h1 class="text-xl font-serif font-semibold text-theme-primary mb-2">
          {{ document.title }}
        </h1>

        <!-- Metadata -->
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-theme-muted mb-4">
          <span class="px-2 py-0.5 bg-theme-tertiary border border-theme text-xs">
            {{ documentTypeLabels[document.type] }}
          </span>
          <span v-if="document.date">
            {{ formatFullDate(document.date, document.dateApproximate, document.yearOnly) }}
            <span v-if="document.dateApproximate" class="text-xs">(approx)</span>
          </span>
          <span v-if="document.familyName">
            Family: {{ document.familyName }}
          </span>
        </div>

        <!-- Linked Persons -->
        <div v-if="linkedPersons.length > 0" class="mb-6">
          <h2 class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Linked Persons</h2>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="person in linkedPersons"
              :key="person.id"
              @click="goToPerson(person.id!)"
              class="px-2 py-1 text-xs border border-theme bg-theme-tertiary text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
            >
              {{ getDisplayName(person) }}
            </button>
          </div>
        </div>

        <!-- File Preview -->
        <div v-if="fileUrl" class="mb-6">
          <h2 class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Attached File</h2>
          <div class="border border-theme bg-theme-tertiary">
            <!-- Image preview -->
            <div v-if="isImage" class="p-4">
              <img
                :src="fileUrl"
                :alt="document.title"
                class="max-w-full max-h-[400px] mx-auto"
              />
            </div>

            <!-- PDF preview -->
            <div v-else-if="isPdf" class="h-[400px]">
              <iframe
                :src="fileUrl"
                class="w-full h-full"
                title="PDF preview"
              />
            </div>

            <!-- Other file types -->
            <div v-else class="p-6 text-center">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-10 h-10 mx-auto text-theme-muted mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              <p class="text-xs text-theme-muted">File attached</p>
            </div>

            <!-- Download button -->
            <div class="border-t border-theme p-2 flex justify-end">
              <button
                @click="downloadFile"
                class="px-2 py-1 text-xs border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
              >
                Download
              </button>
            </div>
          </div>
        </div>

        <!-- Text Content -->
        <div v-if="document.content" class="mb-6">
          <h2 class="text-xs font-medium text-theme-muted uppercase tracking-wider mb-2">Content</h2>
          <div class="p-3 border border-theme bg-theme-tertiary">
            <p class="text-sm text-theme-secondary whitespace-pre-wrap leading-relaxed">
              {{ document.content }}
            </p>
          </div>
        </div>

        <!-- No content message -->
        <div v-if="!fileUrl && !document.content" class="py-6 text-center">
          <p class="text-sm text-theme-muted">This document has no content or attached file.</p>
        </div>
      </div>
    </div>

    <!-- Edit Modal -->
    <DocumentFormModal
      v-if="showEditModal && document"
      :document="document"
      @close="showEditModal = false"
      @saved="() => { showEditModal = false; loadDocument() }"
    />
  </div>
</template>
