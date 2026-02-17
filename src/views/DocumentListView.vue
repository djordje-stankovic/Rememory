<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { documentRepository } from '../db/repositories/DocumentRepository'
import { personRepository } from '../db/repositories/PersonRepository'
import { formatPhotoDate } from '../utils/dateUtils'
import DocumentFormModal from '../components/document/DocumentFormModal.vue'
import type { Person, DocumentType, Document } from '../types'
import { documentTypeLabels, getDisplayName } from '../types'
import type { Subscription } from 'dexie'

const router = useRouter()

// Data - using liveQuery subscription
const documents = ref<Document[]>([])
const persons = ref<Person[]>([])
const personMap = ref<Map<number, Person>>(new Map())

// Filters
const filterType = ref<DocumentType | ''>('')
const filterPersonId = ref<number | ''>('')
const searchQuery = ref('')

// Modal state
const showAddModal = ref(false)

// Subscription for live query
let subscription: Subscription | undefined

// Load persons for filter and display
onMounted(async () => {
  persons.value = await personRepository.getAll()
  for (const person of persons.value) {
    if (person.id) {
      personMap.value.set(person.id, person)
    }
  }

  // Subscribe to documents
  const observable = documentRepository.observeAll()
  subscription = observable.subscribe({
    next: (docs) => {
      documents.value = docs
    },
  })
})

onUnmounted(() => {
  subscription?.unsubscribe()
})

// Filtered documents
const filteredDocuments = computed(() => {
  if (!documents.value) return []

  return documents.value.filter(doc => {
    // Type filter
    if (filterType.value && doc.type !== filterType.value) {
      return false
    }

    // Person filter
    if (filterPersonId.value && !doc.personIds.includes(filterPersonId.value as number)) {
      return false
    }

    // Search filter
    if (searchQuery.value) {
      const query = searchQuery.value.toLowerCase()
      const matchesTitle = doc.title.toLowerCase().includes(query)
      const matchesContent = doc.content?.toLowerCase().includes(query) ?? false
      if (!matchesTitle && !matchesContent) {
        return false
      }
    }

    return true
  })
})

// Get person names for a document
const getPersonNames = (personIds: number[]): string[] => {
  return personIds
    .map(id => {
      const person = personMap.value.get(id)
      return person ? getDisplayName(person) : undefined
    })
    .filter((name): name is string => !!name)
}

// Get document type icon
const getTypeIcon = (type: DocumentType): string => {
  const icons: Record<DocumentType, string> = {
    letter: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
    certificate: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
    story: 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
    note: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
    record: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    newspaper: 'M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z',
    other: 'M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z',
  }
  return icons[type] || icons.other
}

// Navigate to document detail
const viewDocument = (id: number) => {
  router.push(`/document/${id}`)
}

// Document type options for filter
const documentTypes = Object.entries(documentTypeLabels) as [DocumentType, string][]
</script>

<template>
  <div class="min-h-screen bg-theme-primary">
    <!-- Header -->
    <header class="border-b border-theme bg-theme-secondary">
      <div class="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
        <div class="flex items-center gap-4">
          <router-link to="/" class="text-theme-muted hover:text-theme-primary transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </router-link>
          <h1 class="text-xl font-serif font-semibold text-theme-primary">Documents</h1>
        </div>
        <button
          @click="showAddModal = true"
          class="px-4 py-2 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-90 transition-opacity"
        >
          + Add Document
        </button>
      </div>
    </header>

    <!-- Filters -->
    <div class="border-b border-theme bg-theme-secondary">
      <div class="max-w-5xl mx-auto px-4 py-3 flex flex-wrap gap-3 items-center">
        <!-- Type filter -->
        <select
          v-model="filterType"
          class="px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none"
        >
          <option value="">All Types</option>
          <option v-for="[type, label] in documentTypes" :key="type" :value="type">
            {{ label }}
          </option>
        </select>

        <!-- Person filter -->
        <select
          v-model="filterPersonId"
          class="px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary focus:outline-none"
        >
          <option value="">All Persons</option>
          <option v-for="person in persons" :key="person.id" :value="person.id">
            {{ getDisplayName(person) }}
          </option>
        </select>

        <!-- Search -->
        <div class="flex-1 min-w-[200px]">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search documents..."
            class="w-full px-3 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder-theme-muted focus:outline-none"
          />
        </div>
      </div>
    </div>

    <!-- Document List -->
    <div class="max-w-5xl mx-auto px-4 py-6">
      <div v-if="filteredDocuments.length === 0" class="text-center py-12">
        <p class="text-theme-muted">No documents found</p>
        <button
          @click="showAddModal = true"
          class="mt-4 text-sm text-theme-secondary hover:text-theme-primary"
        >
          Add your first document
        </button>
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="doc in filteredDocuments"
          :key="doc.id"
          @click="viewDocument(doc.id!)"
          class="flex items-start gap-4 p-4 border border-theme bg-theme-secondary hover:bg-theme-tertiary cursor-pointer transition-colors"
        >
          <!-- Icon -->
          <div class="flex-shrink-0 w-10 h-10 flex items-center justify-center bg-theme-tertiary border border-theme">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" :d="getTypeIcon(doc.type)" />
            </svg>
          </div>

          <!-- Content -->
          <div class="flex-1 min-w-0">
            <h3 class="text-sm font-medium text-theme-primary truncate">
              {{ doc.title }}
            </h3>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-theme-muted">
              <span>{{ documentTypeLabels[doc.type] }}</span>
              <span v-if="doc.familyName">Family: {{ doc.familyName }}</span>
              <span v-if="getPersonNames(doc.personIds).length > 0">
                Linked: {{ getPersonNames(doc.personIds).join(', ') }}
              </span>
            </div>
          </div>

          <!-- Date -->
          <div v-if="doc.date" class="flex-shrink-0 text-sm text-theme-muted tabular-nums">
            {{ formatPhotoDate(doc.date, doc.dateApproximate, doc.yearOnly) }}
          </div>
        </div>
      </div>
    </div>

    <!-- Add Document Modal -->
    <DocumentFormModal
      v-if="showAddModal"
      @close="showAddModal = false"
      @saved="(id) => { showAddModal = false; viewDocument(id) }"
    />
  </div>
</template>
