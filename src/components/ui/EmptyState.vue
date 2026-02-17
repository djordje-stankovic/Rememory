<script setup lang="ts">
defineProps<{
  icon?: 'tree' | 'photo' | 'person' | 'document' | 'search'
  title: string
  description?: string
  showActions?: boolean
}>()

defineEmits<{
  (e: 'primary-action'): void
  (e: 'secondary-action'): void
}>()

const icons = {
  tree: `<svg class="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v1m0 16v1m-8-9H3m18 0h-1M5.6 5.6l.7.7m12.4 12.4l.7.7M5.6 18.4l.7-.7m12.4-12.4l.7-.7"/>
    <circle cx="12" cy="12" r="4"/>
    <path stroke-linecap="round" d="M12 8V4m0 16v-4M8 12H4m16 0h-4"/>
  </svg>`,
  photo: `<svg class="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
    <rect x="3" y="3" width="18" height="18" rx="2"/>
    <circle cx="8.5" cy="8.5" r="1.5"/>
    <path stroke-linecap="round" stroke-linejoin="round" d="m21 15-5-5L5 21"/>
  </svg>`,
  person: `<svg class="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"/>
  </svg>`,
  document: `<svg class="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
    <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>
  </svg>`,
  search: `<svg class="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
    <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>
  </svg>`
}
</script>

<template>
  <div class="flex flex-col items-center justify-center p-8 text-center">
    <!-- Icon -->
    <div
      v-if="icon"
      class="text-theme-muted mb-4 opacity-50"
      v-html="icons[icon]"
    ></div>

    <!-- Title -->
    <h3 class="text-xl font-semibold text-theme-primary mb-2" style="font-family: 'Libre Baskerville', serif;">
      {{ title }}
    </h3>

    <!-- Description -->
    <p v-if="description" class="text-theme-secondary max-w-md mb-6">
      {{ description }}
    </p>

    <!-- Action Buttons Slot -->
    <div v-if="showActions" class="flex flex-col sm:flex-row gap-3">
      <slot name="actions">
        <button
          @click="$emit('primary-action')"
          class="px-6 py-3 bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-90 transition-opacity font-medium"
        >
          <slot name="primary-button">Get Started</slot>
        </button>
        <button
          @click="$emit('secondary-action')"
          class="px-6 py-3 border border-theme text-theme-secondary rounded-lg hover:bg-theme-tertiary transition-colors"
        >
          <slot name="secondary-button">Learn More</slot>
        </button>
      </slot>
    </div>

    <!-- Additional Content Slot -->
    <slot></slot>
  </div>
</template>
