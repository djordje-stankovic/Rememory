<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { documentRepository } from '../db/repositories/DocumentRepository'
import { formatFullDate } from '../utils/dateUtils'
import DocumentFormModal from '../components/document/DocumentFormModal.vue'
import type { Document, Person } from '../types'
import { documentTypeLabels, getDisplayName } from '../types'

const router = useRouter()
const route = useRoute()

// Data
const document = ref<Document | null>(null)
const linkedPersons = ref<Person[]>([])
const isLoading = ref(true)
const showEditModal = ref(false)
const fileUrl = ref<string | null>(null)

// Get document ID from route
const documentId = computed(() => {
  const id = route.params.id
  return typeof id === 'string' ? parseInt(id, 10) : null
})

// Load document
const loadDocument = async () => {
  if (!documentId.value) {
    router.push('/documents')
    return
  }

  isLoading.value = true

  const result = await documentRepository.getWithPersons(documentId.value)
  if (!result) {
    router.push('/documents')
    return
  }

  document.value = result.document
  linkedPersons.value = result.persons

  // Create file URL if document has a file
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
  router.push('/documents')
}

// Navigate to person
const goToPerson = (personId: number) => {
  router.push(`/?person=${personId}`)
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

// Watch for route changes
watch(() => route.params.id, loadDocument)

onMounted(loadDocument)
</script>

<template>
  <div class="min-h-screen bg-theme-primary">
    <!-- Header -->
    <header class="border-b border-theme bg-theme-secondary">
      <div class="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
        <div class="flex items-center gap-4">
          <router-link to="/documents" class="text-theme-muted hover:text-theme-primary transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </router-link>
          <span class="text-sm text-theme-muted">Documents</span>
        </div>
        <div v-if="document" class="flex items-center gap-2">
          <button
            @click="showEditModal = true"
            class="px-3 py-1.5 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
          >
            Edit
          </button>
          <button
            @click="deleteDocument"
            class="px-3 py-1.5 text-sm text-red-400 hover:text-red-300 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </header>

    <!-- Loading -->
    <div v-if="isLoading" class="max-w-4xl mx-auto px-4 py-12 text-center">
      <p class="text-theme-muted">Loading...</p>
    </div>

    <!-- Document Content -->
    <div v-else-if="document" class="max-w-4xl mx-auto px-4 py-8">
      <!-- Title -->
      <h1 class="text-2xl font-serif font-semibold text-theme-primary mb-2">
        {{ document.title }}
      </h1>

      <!-- Metadata -->
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-theme-muted mb-6">
        <span class="px-2 py-0.5 bg-theme-tertiary border border-theme">
          {{ documentTypeLabels[document.type] }}
        </span>
        <span v-if="document.date">
          {{ formatFullDate(document.date, document.dateApproximate, document.yearOnly) }}
          <span v-if="document.dateApproximate" class="text-xs">(approximate)</span>
        </span>
        <span v-if="document.familyName">
          Family: {{ document.familyName }}
        </span>
      </div>

      <!-- Linked Persons -->
      <div v-if="linkedPersons.length > 0" class="mb-8">
        <h2 class="text-sm font-medium text-theme-primary mb-2">Linked Persons</h2>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="person in linkedPersons"
            :key="person.id"
            @click="goToPerson(person.id!)"
            class="px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-colors"
          >
            {{ getDisplayName(person) }}
          </button>
        </div>
      </div>

      <!-- File Preview -->
      <div v-if="fileUrl" class="mb-8">
        <h2 class="text-sm font-medium text-theme-primary mb-2">Attached File</h2>
        <div class="border border-theme bg-theme-tertiary">
          <!-- Image preview -->
          <div v-if="isImage" class="p-4">
            <img
              :src="fileUrl"
              :alt="document.title"
              class="max-w-full max-h-[500px] mx-auto"
            />
          </div>

          <!-- PDF preview -->
          <div v-else-if="isPdf" class="h-[600px]">
            <iframe
              :src="fileUrl"
              class="w-full h-full"
              title="PDF preview"
            />
          </div>

          <!-- Other file types -->
          <div v-else class="p-8 text-center">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-12 h-12 mx-auto text-theme-muted mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            <p class="text-sm text-theme-muted mb-4">File attached</p>
          </div>

          <!-- Download button -->
          <div class="border-t border-theme p-3 flex justify-end">
            <button
              @click="downloadFile"
              class="px-3 py-1.5 text-sm border border-theme text-theme-secondary hover:text-theme-primary transition-colors"
            >
              Download
            </button>
          </div>
        </div>
      </div>

      <!-- Text Content -->
      <div v-if="document.content" class="mb-8">
        <h2 class="text-sm font-medium text-theme-primary mb-2">Content</h2>
        <div class="p-4 border border-theme bg-theme-tertiary">
          <p class="text-sm text-theme-secondary whitespace-pre-wrap leading-relaxed">
            {{ document.content }}
          </p>
        </div>
      </div>

      <!-- No content message -->
      <div v-if="!fileUrl && !document.content" class="py-8 text-center">
        <p class="text-theme-muted">This document has no content or attached file.</p>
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
