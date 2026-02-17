<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{
  show: boolean
  isExporting: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  export: [options: { includeData: boolean; includeEmbeddings: boolean }]
}>()

const exportOptions = ref({ includeData: true, includeEmbeddings: false })

// Reset options when modal opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    exportOptions.value = { includeData: true, includeEmbeddings: false }
  }
})

const handleExport = () => {
  emit('export', { ...exportOptions.value })
}

const handleClose = () => {
  emit('update:show', false)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50"
      @click.self="handleClose"
    >
      <div class="bg-theme-secondary border border-theme rounded-lg shadow-2xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold text-theme-primary mb-4">Export Data</h2>

        <div class="space-y-3 mb-6">
          <label class="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              v-model="exportOptions.includeData"
              class="w-4 h-4 accent-cyan-500"
            />
            <div>
              <span class="text-theme-primary">Data</span>
              <p class="text-xs text-theme-muted">Persons, photos, tags, relationships</p>
            </div>
          </label>

          <label class="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              v-model="exportOptions.includeEmbeddings"
              class="w-4 h-4 accent-cyan-500"
            />
            <div>
              <span class="text-theme-primary">Face Embeddings</span>
              <p class="text-xs text-theme-muted">For face recognition (large file size)</p>
            </div>
          </label>
        </div>

        <div class="flex gap-3">
          <button
            @click="handleExport"
            :disabled="isExporting || (!exportOptions.includeData && !exportOptions.includeEmbeddings)"
            class="flex-1 py-2 bg-cyan-600 text-white hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors rounded"
          >
            {{ isExporting ? 'Exporting...' : 'Export' }}
          </button>
          <button
            @click="handleClose"
            class="px-4 py-2 border border-theme text-theme-secondary hover:text-theme-primary transition-colors rounded"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
