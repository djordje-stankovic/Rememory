<script setup lang="ts">
defineProps<{
  previewUrl: string
  loadingProgress: string
}>()

const emit = defineEmits<{
  skip: []
}>()
</script>

<template>
  <div class="relative w-full h-full flex items-center justify-center overflow-hidden">
    <!-- Background image (dimmed) -->
    <img
      :src="previewUrl"
      alt="Preview"
      class="absolute inset-0 w-full h-full object-contain opacity-30"
    />

    <!-- Overlay content -->
    <div class="relative z-10 flex flex-col items-center text-center p-8">
      <!-- Spinner -->
      <div class="mb-6">
        <svg
          class="w-12 h-12 text-theme-muted animate-spin"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            class="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            stroke-width="4"
          />
          <path
            class="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      </div>

      <!-- Status text -->
      <p class="text-theme-primary text-lg mb-2">
        {{ loadingProgress || 'Analyzing image...' }}
      </p>

      <p class="text-theme-muted text-sm mb-8">
        Looking for faces in your photo
      </p>

      <!-- Skip button -->
      <button
        @click="emit('skip')"
        class="px-4 py-2 text-sm text-theme-secondary hover:text-theme-primary border border-theme hover:border-theme-strong transition-colors rounded-full"
      >
        Skip analysis
      </button>
    </div>
  </div>
</template>
