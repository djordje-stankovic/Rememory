<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{
  fileSelected: [file: File]
}>()

const isDragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const handleDragEnter = (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = true
}

const handleDragLeave = (e: DragEvent) => {
  e.preventDefault()
  // Only set to false if leaving the drop zone (not entering a child)
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = e.clientX
  const y = e.clientY
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
    isDragging.value = false
  }
}

const handleDragOver = (e: DragEvent) => {
  e.preventDefault()
}

const handleDrop = (e: DragEvent) => {
  e.preventDefault()
  isDragging.value = false

  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    const file = files[0]
    if (file.type.startsWith('image/')) {
      emit('fileSelected', file)
    }
  }
}

const handleClick = () => {
  fileInput.value?.click()
}

const handleFileInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  const files = target.files
  if (files && files.length > 0) {
    emit('fileSelected', files[0])
  }
}
</script>

<template>
  <div class="flex flex-col items-center justify-center h-full p-8">
    <div
      @dragenter="handleDragEnter"
      @dragleave="handleDragLeave"
      @dragover="handleDragOver"
      @drop="handleDrop"
      @click="handleClick"
      class="w-full max-w-2xl aspect-[4/3] flex flex-col items-center justify-center border-2 border-dashed cursor-pointer transition-all duration-300 rounded-2xl"
      :class="[
        isDragging
          ? 'border-theme-strong bg-theme-tertiary scale-[1.02]'
          : 'border-theme hover:border-theme-strong animate-drop-pulse'
      ]"
    >
      <!-- Upload icon -->
      <div class="mb-6 text-theme-muted">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-16 h-16"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1"
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
      </div>

      <!-- Main text -->
      <h2
        class="text-2xl mb-2 text-theme-primary"
        style="font-family: 'Libre Baskerville', serif;"
      >
        Drop a memory here
      </h2>

      <!-- Subtext -->
      <p class="text-theme-muted text-sm text-center max-w-md">
        Old photographs, phone pictures, family documents...
      </p>

      <!-- Click hint -->
      <p class="mt-6 text-theme-muted text-xs">
        or click to browse
      </p>
    </div>

    <!-- Hidden file input -->
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      class="hidden"
      @change="handleFileInput"
    />
  </div>
</template>
