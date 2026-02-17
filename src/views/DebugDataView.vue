<script setup lang="ts">
import { ref, onMounted, computed, reactive } from 'vue'
import { db } from '../db'
import type { Person, Family, Photo, Tag, Relationship, Document, FaceEmbedding } from '../types'

// Data state
const persons = ref<Person[]>([])
const families = ref<Family[]>([])
const photos = ref<Photo[]>([])
const tags = ref<Tag[]>([])
const relationships = ref<Relationship[]>([])
const documents = ref<Document[]>([])
const faceEmbeddings = ref<FaceEmbedding[]>([])

const isLoading = ref(true)
const searchQuery = ref('')
const expandedTables = ref<Set<string>>(new Set(['persons', 'families']))
const expandedRows = ref<Set<string>>(new Set())

// Per-table filters
const tableFilters = reactive<Record<string, string>>({
  persons: '',
  families: '',
  photos: '',
  tags: '',
  relationships: '',
  documents: '',
  faceEmbeddings: ''
})

// Per-table filter field selection (empty string = all fields)
const tableFilterFields = reactive<Record<string, string>>({
  persons: '',
  families: '',
  photos: '',
  tags: '',
  relationships: '',
  documents: '',
  faceEmbeddings: ''
})

// Editing state
const editingRow = ref<string | null>(null) // "tableName-id"
const editingData = ref<Record<string, any>>({})
const isSaving = ref(false)

// Load all data
async function loadAllData() {
  isLoading.value = true
  try {
    const [p, f, ph, t, r, d, fe] = await Promise.all([
      db.persons.toArray(),
      db.families.toArray(),
      db.photos.toArray(),
      db.tags.toArray(),
      db.relationships.toArray(),
      db.documents.toArray(),
      db.faceEmbeddings.toArray(),
    ])
    persons.value = p
    families.value = f
    photos.value = ph
    tags.value = t
    relationships.value = r
    documents.value = d
    faceEmbeddings.value = fe
  } catch (error) {
    console.error('Failed to load data:', error)
  } finally {
    isLoading.value = false
  }
}

// Table definitions
const tables = computed(() => [
  { name: 'persons', label: 'Persons', data: persons.value, count: persons.value.length },
  { name: 'families', label: 'Families', data: families.value, count: families.value.length },
  { name: 'photos', label: 'Photos', data: photos.value, count: photos.value.length },
  { name: 'tags', label: 'Tags', data: tags.value, count: tags.value.length },
  { name: 'relationships', label: 'Relationships', data: relationships.value, count: relationships.value.length },
  { name: 'documents', label: 'Documents', data: documents.value, count: documents.value.length },
  { name: 'faceEmbeddings', label: 'Face Embeddings', data: faceEmbeddings.value, count: faceEmbeddings.value.length },
])

// Get available fields for a table
function getTableFields(data: any[]): string[] {
  if (data.length === 0) return []
  const firstItem = data[0]
  return Object.keys(firstItem).filter(key => {
    const value = firstItem[key]
    // Exclude blobs and large arrays (embeddings)
    if (value instanceof Blob) return false
    if (Array.isArray(value) && value.length > 50 && typeof value[0] === 'number') return false
    return true
  }).sort((a, b) => {
    if (a === 'id') return -1
    if (b === 'id') return 1
    return a.localeCompare(b)
  })
}

// Filter data based on global search and table-specific filter
function filterData(data: any[], tableName: string): any[] {
  let result = data

  // Apply global search
  if (searchQuery.value.trim()) {
    const query = searchQuery.value.toLowerCase()
    result = result.filter(item => {
      return Object.entries(item).some(([_key, value]) => {
        if (value === null || value === undefined) return false
        if (value instanceof Blob) return false
        if (Array.isArray(value)) {
          return value.some(v => String(v).toLowerCase().includes(query))
        }
        return String(value).toLowerCase().includes(query)
      })
    })
  }

  // Apply table-specific filter
  const tableFilter = tableFilters[tableName]?.trim()
  if (tableFilter) {
    const query = tableFilter.toLowerCase()
    const filterField = tableFilterFields[tableName]

    result = result.filter(item => {
      // If a specific field is selected, only search that field
      if (filterField) {
        const value = item[filterField]
        if (value === null || value === undefined) return false
        if (value instanceof Blob) return false
        if (Array.isArray(value)) {
          return value.some(v => String(v).toLowerCase().includes(query))
        }
        return String(value).toLowerCase().includes(query)
      }

      // Otherwise search all fields
      return Object.entries(item).some(([_key, value]) => {
        if (value === null || value === undefined) return false
        if (value instanceof Blob) return false
        if (Array.isArray(value)) {
          return value.some(v => String(v).toLowerCase().includes(query))
        }
        return String(value).toLowerCase().includes(query)
      })
    })
  }

  return result
}

// Format value for display
function formatValue(_key: string, value: any): string {
  if (value === null || value === undefined) return '—'
  if (value instanceof Blob) return `[Blob: ${value.type}, ${formatBytes(value.size)}]`
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    if (value.length > 10) return `[Array: ${value.length} items]`
    // Check if it's an embedding (array of numbers)
    if (typeof value[0] === 'number' && value.length > 50) {
      return `[Float32Array: ${value.length} values]`
    }
    return JSON.stringify(value)
  }
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'string' && value.length > 100) return value.substring(0, 100) + '...'
  return String(value)
}

// Format bytes
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

// Get value type for styling
function getValueType(value: any): string {
  if (value === null || value === undefined) return 'null'
  if (value instanceof Blob) return 'blob'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'string') {
    // Check if it's a date
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return 'date'
    return 'string'
  }
  return 'object'
}

// Toggle table expansion
function toggleTable(tableName: string) {
  if (expandedTables.value.has(tableName)) {
    expandedTables.value.delete(tableName)
  } else {
    expandedTables.value.add(tableName)
  }
}

// Toggle row expansion
function toggleRow(tableRowKey: string) {
  if (expandedRows.value.has(tableRowKey)) {
    expandedRows.value.delete(tableRowKey)
  } else {
    expandedRows.value.add(tableRowKey)
  }
}

// Get all keys from an object, sorted with id first
function getObjectKeys(obj: any): string[] {
  const keys = Object.keys(obj)
  // Sort: id first, then alphabetically, blobs last
  return keys.sort((a, b) => {
    if (a === 'id') return -1
    if (b === 'id') return 1
    const aIsBlob = obj[a] instanceof Blob
    const bIsBlob = obj[b] instanceof Blob
    if (aIsBlob && !bIsBlob) return 1
    if (!aIsBlob && bIsBlob) return -1
    return a.localeCompare(b)
  })
}

// Get display label for a row
function getRowLabel(tableName: string, item: any): string {
  switch (tableName) {
    case 'persons':
      return `${item.firstName} ${item.lastName}` + (item.nickname ? ` (${item.nickname})` : '')
    case 'families':
      return item.name + (item.birthPlace ? ` - ${item.birthPlace}` : '')
    case 'photos':
      return item.originalFilename || `Photo #${item.id}`
    case 'tags':
      return `Person ${item.personId} on Photo ${item.photoId}`
    case 'relationships':
      return `${item.personId1} → ${item.personId2} (${item.type})`
    case 'documents':
      return item.title || `Document #${item.id}`
    case 'faceEmbeddings':
      return `Person ${item.personId}` + (item.sourceTagId ? ` (Tag ${item.sourceTagId})` : '')
    default:
      return `#${item.id}`
  }
}

// Delete a record with confirmation
async function deleteRecord(tableName: string, item: any) {
  const label = getRowLabel(tableName, item)
  const confirmed = confirm(`Delete "${label}" (ID: ${item.id}) from ${tableName}?\n\nThis cannot be undone.`)

  if (!confirmed) return

  try {
    const table = db.table(tableName)
    await table.delete(item.id)
    await loadAllData()
  } catch (error) {
    console.error('Failed to delete record:', error)
    alert('Failed to delete record: ' + (error as Error).message)
  }
}

// Start editing a row
function startEditing(tableName: string, item: any) {
  const rowKey = `${tableName}-${item.id}`
  editingRow.value = rowKey
  // Deep clone the item for editing (exclude blobs and complex arrays)
  editingData.value = {}
  for (const key of Object.keys(item)) {
    const value = item[key]
    if (value instanceof Blob) {
      // Skip blobs
      continue
    }
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'number' && value.length > 50) {
      // Skip embeddings
      continue
    }
    editingData.value[key] = value
  }
}

// Cancel editing
function cancelEditing() {
  editingRow.value = null
  editingData.value = {}
}

// Check if a field is editable
function isFieldEditable(key: string, value: any): boolean {
  if (key === 'id' || key === 'createdAt' || key === 'updatedAt') return false
  if (value instanceof Blob) return false
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'number' && value.length > 50) return false
  return true
}

// Get input type for a field
function getInputType(key: string, value: any): string {
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'checkbox'
  if (key.toLowerCase().includes('date')) return 'text'
  return 'text'
}

// Parse value for saving
function parseValueForSave(_key: string, value: any, originalValue: any): any {
  if (originalValue === null || originalValue === undefined) {
    if (value === '' || value === 'null') return null
  }
  if (typeof originalValue === 'number') {
    const num = parseFloat(String(value))
    return isNaN(num) ? null : num
  }
  if (typeof originalValue === 'boolean') {
    return value === 'true' || value === true
  }
  if (Array.isArray(originalValue)) {
    try {
      return JSON.parse(value)
    } catch {
      return originalValue
    }
  }
  if (typeof originalValue === 'object' && originalValue !== null) {
    try {
      return JSON.parse(value)
    } catch {
      return originalValue
    }
  }
  if (value === '' || value === 'null') return null
  return value
}

// Save edited record
async function saveEditing(tableName: string, originalItem: any) {
  const confirmed = confirm(`Save changes to ${getRowLabel(tableName, originalItem)}?\n\nThis will update the database.`)
  if (!confirmed) return

  isSaving.value = true
  try {
    const table = db.table(tableName)
    const updates: Record<string, any> = {}

    // Compare and collect changes
    for (const key of Object.keys(editingData.value)) {
      if (key === 'id') continue
      const newValue = editingData.value[key]
      const originalValue = originalItem[key]

      // Parse the value appropriately
      const parsedValue = parseValueForSave(key, newValue, originalValue)

      // Check if value actually changed
      if (JSON.stringify(parsedValue) !== JSON.stringify(originalValue)) {
        updates[key] = parsedValue
      }
    }

    if (Object.keys(updates).length === 0) {
      alert('No changes detected.')
      cancelEditing()
      return
    }

    // Add updatedAt if the table has it
    if ('updatedAt' in originalItem) {
      updates.updatedAt = new Date().toISOString()
    }

    await table.update(originalItem.id, updates)
    await loadAllData()
    cancelEditing()
  } catch (error) {
    console.error('Failed to save record:', error)
    alert('Failed to save record: ' + (error as Error).message)
  } finally {
    isSaving.value = false
  }
}

onMounted(() => {
  loadAllData()
})
</script>

<template>
  <div class="min-h-screen bg-theme-primary text-theme-primary">
    <!-- Header -->
    <div class="sticky top-0 z-10 bg-theme-secondary border-b border-theme p-4">
      <div class="max-w-7xl mx-auto">
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-4">
            <router-link to="/" class="text-theme-muted hover:text-theme-primary transition-colors">
              <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </router-link>
            <h1 class="text-xl font-bold">Database Debug View</h1>
          </div>
          <button
            @click="loadAllData"
            :disabled="isLoading"
            class="px-3 py-1.5 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded text-sm hover:opacity-90 disabled:opacity-50"
          >
            {{ isLoading ? 'Loading...' : 'Refresh' }}
          </button>
        </div>

        <!-- Search -->
        <div class="relative">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search across all tables..."
            class="w-full px-4 py-2 pl-10 border border-theme bg-theme-tertiary text-theme-primary rounded-lg
                   placeholder:text-theme-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)]"
          />
          <svg class="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <!-- Stats -->
        <div class="flex flex-wrap gap-4 mt-4 text-sm">
          <div v-for="table in tables" :key="table.name" class="px-3 py-1 bg-theme-tertiary rounded">
            <span class="text-theme-muted">{{ table.label }}:</span>
            <span class="ml-1 font-medium">{{ table.count }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Content -->
    <div class="max-w-7xl mx-auto p-4 space-y-4">
      <div v-if="isLoading" class="flex items-center justify-center py-20">
        <svg class="w-8 h-8 animate-spin text-theme-muted" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
      </div>

      <template v-else>
        <!-- Tables -->
        <div v-for="table in tables" :key="table.name" class="border border-theme rounded-lg overflow-hidden">
          <!-- Table Header -->
          <button
            @click="toggleTable(table.name)"
            class="w-full px-4 py-3 bg-theme-secondary flex items-center justify-between hover:bg-theme-tertiary transition-colors"
          >
            <div class="flex items-center gap-3">
              <svg
                class="w-5 h-5 text-theme-muted transition-transform"
                :class="{ 'rotate-90': expandedTables.has(table.name) }"
                fill="none" viewBox="0 0 24 24" stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
              <span class="font-semibold">{{ table.label }}</span>
              <span class="text-sm text-theme-muted">({{ filterData(table.data, table.name).length }} / {{ table.count }})</span>
            </div>
          </button>

          <!-- Table Filter (inline, below header) -->
          <div v-if="expandedTables.has(table.name)" class="px-4 py-2 bg-theme-secondary/50 border-b border-theme">
            <div class="flex items-center gap-2">
              <!-- Field selector -->
              <select
                v-model="tableFilterFields[table.name]"
                class="px-2 py-1.5 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded
                       focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)] min-w-[120px]"
                @click.stop
              >
                <option value="">All fields</option>
                <option v-for="field in getTableFields(table.data)" :key="field" :value="field">
                  {{ field }}
                </option>
              </select>

              <!-- Filter input -->
              <div class="relative flex-1">
                <input
                  v-model="tableFilters[table.name]"
                  type="text"
                  :placeholder="tableFilterFields[table.name] ? `Filter by ${tableFilterFields[table.name]}...` : `Filter ${table.label.toLowerCase()}...`"
                  class="w-full px-3 py-1.5 pl-8 text-sm border border-theme bg-theme-tertiary text-theme-primary rounded
                         placeholder:text-theme-muted focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                  @click.stop
                />
                <svg class="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <button
                  v-if="tableFilters[table.name]"
                  @click.stop="tableFilters[table.name] = ''"
                  class="absolute right-2 top-1/2 -translate-y-1/2 text-theme-muted hover:text-theme-primary"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- Clear all filters button -->
              <button
                v-if="tableFilters[table.name] || tableFilterFields[table.name]"
                @click.stop="tableFilters[table.name] = ''; tableFilterFields[table.name] = ''"
                class="px-2 py-1.5 text-xs text-theme-muted hover:text-theme-primary border border-theme rounded hover:bg-theme-tertiary transition-colors"
                title="Clear filter"
              >
                Reset
              </button>
            </div>
          </div>

          <!-- Table Content -->
          <div v-if="expandedTables.has(table.name)" class="divide-y divide-theme">
            <div v-if="filterData(table.data, table.name).length === 0" class="px-4 py-8 text-center text-theme-muted">
              No data found
            </div>

            <div
              v-for="(item, index) in filterData(table.data, table.name)"
              :key="item.id || index"
              class="bg-theme-primary"
            >
              <!-- Row Header -->
              <div class="flex items-center hover:bg-theme-tertiary transition-colors">
                <button
                  @click="toggleRow(`${table.name}-${item.id || index}`)"
                  class="flex-1 px-4 py-2 flex items-center gap-3 text-left"
                >
                  <svg
                    class="w-4 h-4 text-theme-muted transition-transform shrink-0"
                    :class="{ 'rotate-90': expandedRows.has(`${table.name}-${item.id || index}`) }"
                    fill="none" viewBox="0 0 24 24" stroke="currentColor"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                  </svg>
                  <span class="text-xs font-mono text-theme-muted w-12">{{ item.id ?? '—' }}</span>
                  <span class="text-sm truncate">{{ getRowLabel(table.name, item) }}</span>
                </button>
                <!-- Edit button -->
                <button
                  v-if="editingRow !== `${table.name}-${item.id}`"
                  @click.stop="startEditing(table.name, item)"
                  class="px-3 py-2 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 transition-colors"
                  title="Edit record"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
                <!-- Delete button -->
                <button
                  @click.stop="deleteRecord(table.name, item)"
                  class="px-3 py-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                  title="Delete record"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>

              <!-- Row Details -->
              <div
                v-if="expandedRows.has(`${table.name}-${item.id || index}`)"
                class="px-4 py-3 bg-theme-tertiary border-t border-theme"
              >
                <!-- Edit mode toolbar -->
                <div v-if="editingRow === `${table.name}-${item.id}`" class="flex items-center gap-2 mb-3 pb-3 border-b border-theme">
                  <span class="text-sm text-amber-400 font-medium">Editing mode</span>
                  <div class="flex-1"></div>
                  <button
                    @click="cancelEditing"
                    class="px-3 py-1 text-sm text-theme-secondary border border-theme rounded hover:bg-theme-primary transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    @click="saveEditing(table.name, item)"
                    :disabled="isSaving"
                    class="px-3 py-1 text-sm bg-green-600 text-white rounded hover:bg-green-500 disabled:opacity-50 transition-colors"
                  >
                    {{ isSaving ? 'Saving...' : 'Save Changes' }}
                  </button>
                </div>

                <table class="w-full text-sm">
                  <tbody>
                    <tr v-for="key in getObjectKeys(item)" :key="key" class="border-b border-theme/50 last:border-b-0">
                      <td class="py-1.5 pr-4 font-mono text-theme-muted align-top w-48">
                        {{ key }}
                        <span v-if="!isFieldEditable(key, item[key])" class="text-xs text-theme-muted/50 ml-1">(readonly)</span>
                      </td>
                      <td class="py-1.5 font-mono break-all">
                        <!-- Edit mode -->
                        <template v-if="editingRow === `${table.name}-${item.id}` && isFieldEditable(key, item[key])">
                          <template v-if="typeof item[key] === 'boolean'">
                            <select
                              v-model="editingData[key]"
                              class="w-full px-2 py-1 text-sm border border-theme bg-theme-primary text-theme-primary rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                            >
                              <option :value="true">true</option>
                              <option :value="false">false</option>
                            </select>
                          </template>
                          <template v-else-if="Array.isArray(item[key]) || (typeof item[key] === 'object' && item[key] !== null)">
                            <textarea
                              v-model="editingData[key]"
                              rows="3"
                              class="w-full px-2 py-1 text-sm border border-theme bg-theme-primary text-theme-primary rounded font-mono focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                              :placeholder="JSON.stringify(item[key])"
                            ></textarea>
                          </template>
                          <template v-else>
                            <input
                              v-model="editingData[key]"
                              :type="getInputType(key, item[key])"
                              class="w-full px-2 py-1 text-sm border border-theme bg-theme-primary text-theme-primary rounded focus:outline-none focus:ring-1 focus:ring-[var(--accent-bg)]"
                              :placeholder="String(item[key] ?? '')"
                            />
                          </template>
                        </template>
                        <!-- View mode -->
                        <template v-else>
                          <span
                            :class="{
                              'text-blue-400': getValueType(item[key]) === 'number',
                              'text-green-400': getValueType(item[key]) === 'string',
                              'text-purple-400': getValueType(item[key]) === 'date',
                              'text-amber-400': getValueType(item[key]) === 'boolean',
                              'text-pink-400': getValueType(item[key]) === 'blob',
                              'text-cyan-400': getValueType(item[key]) === 'array',
                              'text-theme-muted': getValueType(item[key]) === 'null',
                            }"
                          >
                            {{ formatValue(key, item[key]) }}
                          </span>
                        </template>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
