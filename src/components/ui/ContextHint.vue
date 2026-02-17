<script setup lang="ts">
import { ref, onMounted } from 'vue'

const props = defineProps<{
  storageKey: string
  message: string
  icon?: 'lightbulb' | 'info' | 'pointer'
}>()

const isVisible = ref(false)
const isDismissed = ref(false)

// Check if hint was already dismissed
onMounted(() => {
  const dismissed = localStorage.getItem(`hint-${props.storageKey}`)
  if (dismissed) {
    isDismissed.value = true
  } else {
    // Show hint after a short delay
    setTimeout(() => {
      isVisible.value = true
    }, 2000)
  }
})

const dismiss = () => {
  isVisible.value = false
  isDismissed.value = true
  localStorage.setItem(`hint-${props.storageKey}`, 'true')
}
</script>

<template>
  <Transition name="hint">
    <div
      v-if="isVisible && !isDismissed"
      class="flex items-center gap-2 px-3 py-2 bg-theme-secondary/90 backdrop-blur-sm border border-theme rounded-lg shadow-lg text-sm"
    >
      <!-- Icon -->
      <svg
        v-if="icon === 'lightbulb' || !icon"
        class="w-4 h-4 text-yellow-500 flex-shrink-0"
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zM15.657 5.757a1 1 0 00-1.414-1.414l-.707.707a1 1 0 001.414 1.414l.707-.707zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM5.05 6.464A1 1 0 106.464 5.05l-.707-.707a1 1 0 00-1.414 1.414l.707.707zM5 10a1 1 0 01-1 1H3a1 1 0 110-2h1a1 1 0 011 1zM8 16v-1h4v1a2 2 0 11-4 0zM12 14c.015-.34.208-.646.477-.859a4 4 0 10-4.954 0c.27.213.462.519.476.859h4.002z" />
      </svg>
      <svg
        v-else-if="icon === 'pointer'"
        class="w-4 h-4 text-[var(--accent-bg)] flex-shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
      </svg>
      <svg
        v-else-if="icon === 'info'"
        class="w-4 h-4 text-blue-400 flex-shrink-0"
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
      </svg>

      <!-- Message -->
      <span class="text-theme-secondary">{{ message }}</span>

      <!-- Dismiss button -->
      <button
        @click="dismiss"
        class="ml-2 text-theme-muted hover:text-theme-primary transition-colors"
        title="Dismiss"
      >
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.hint-enter-active,
.hint-leave-active {
  transition: all 0.3s ease;
}

.hint-enter-from,
.hint-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
</style>
