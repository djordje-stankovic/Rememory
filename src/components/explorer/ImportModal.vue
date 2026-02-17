<script setup lang="ts">
import { ref, watch, computed } from 'vue'

const props = defineProps<{
  show: boolean
  isImporting: boolean
  fileName: string | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  importData: any
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  import: [options: { importData: boolean; importEmbeddings: boolean }]
  cancel: []
}>()

const importOptions = ref({ importData: true, importEmbeddings: false })

// Check what's available in import data
const hasEmbeddings = computed(() => {
  return !!(props.importData?.faceEmbeddings && props.importData.faceEmbeddings.length > 0)
})

// Reset options when modal opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    importOptions.value = {
      importData: true,
      importEmbeddings: hasEmbeddings.value
    }
  }
})

const handleImport = () => {
  emit('import', { ...importOptions.value })
}

const handleCancel = () => {
  emit('cancel')
  emit('update:show', false)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50"
      @click.self="handleCancel"
    >
      <div class="bg-theme-secondary border border-theme rounded-lg shadow-2xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold text-theme-primary mb-2">Import Data</h2>
        <p class="text-sm text-theme-muted mb-4">
          File: {{ fileName }}
        </p>

        <div class="space-y-3 mb-4">
          <label class="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              v-model="importOptions.importData"
              class="w-4 h-4 accent-cyan-500"
            />
            <div>
              <span class="text-theme-primary">Data</span>
              <p class="text-xs text-theme-muted">
                {{ importData?.persons?.length || 0 }} persons,
                {{ importData?.photos?.length || 0 }} photos,
                {{ importData?.tags?.length || 0 }} tags
              </p>
            </div>
          </label>

          <label class="flex items-center gap-3 cursor-pointer" :class="{ 'opacity-50': !hasEmbeddings }">
            <input
              type="checkbox"
              v-model="importOptions.importEmbeddings"
              :disabled="!hasEmbeddings"
              class="w-4 h-4 accent-cyan-500"
            />
            <div>
              <span class="text-theme-primary">Face Embeddings</span>
              <p class="text-xs text-theme-muted">
                {{ importData?.faceEmbeddings?.length || 0 }} embeddings
                {{ !hasEmbeddings ? '(not in file)' : '' }}
              </p>
            </div>
          </label>
        </div>

        <div class="p-3 bg-theme-tertiary rounded text-xs text-theme-muted mb-4">
          Importing will replace existing data for selected categories.
        </div>

        <div class="flex gap-3">
          <button
            @click="handleImport"
            :disabled="isImporting || (!importOptions.importData && !importOptions.importEmbeddings)"
            class="flex-1 py-2 bg-cyan-600 text-white hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors rounded"
          >
            {{ isImporting ? 'Importing...' : 'Import' }}
          </button>
          <button
            @click="handleCancel"
            class="px-4 py-2 border border-theme text-theme-secondary hover:text-theme-primary transition-colors rounded"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
