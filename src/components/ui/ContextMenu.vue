<script setup lang="ts">
import { ref, watch, onUnmounted, nextTick } from 'vue'

export interface MenuItem {
  id: string
  label: string
  icon?: string
  disabled?: boolean
  separator?: boolean
}

const props = defineProps<{
  show: boolean
  x: number
  y: number
  items: MenuItem[]
}>()

const emit = defineEmits<{
  (e: 'select', itemId: string): void
  (e: 'close'): void
}>()

const menuRef = ref<HTMLDivElement | null>(null)
const adjustedPosition = ref({ x: 0, y: 0 })

// Adjust position to keep menu within viewport
const adjustPosition = () => {
  if (!menuRef.value) return

  const rect = menuRef.value.getBoundingClientRect()
  const padding = 8

  let x = props.x
  let y = props.y

  // Adjust if menu would overflow right edge
  if (x + rect.width > window.innerWidth - padding) {
    x = window.innerWidth - rect.width - padding
  }

  // Adjust if menu would overflow bottom edge
  if (y + rect.height > window.innerHeight - padding) {
    y = window.innerHeight - rect.height - padding
  }

  // Ensure not off left/top edge
  x = Math.max(padding, x)
  y = Math.max(padding, y)

  adjustedPosition.value = { x, y }
}

// Handle click outside
const handleClickOutside = (e: MouseEvent) => {
  if (menuRef.value && !menuRef.value.contains(e.target as Node)) {
    emit('close')
  }
}

// Handle escape key
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    emit('close')
  }
}

const handleSelect = (item: MenuItem) => {
  if (item.disabled || item.separator) return
  emit('select', item.id)
  emit('close')
}

watch(() => props.show, async (show) => {
  if (show) {
    await nextTick()
    adjustPosition()
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeydown)
  } else {
    document.removeEventListener('mousedown', handleClickOutside)
    document.removeEventListener('keydown', handleKeydown)
  }
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
})

const icons: Record<string, string> = {
  'add-child': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>`,
  'add-parent': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18"/></svg>`,
  'add-spouse': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/></svg>`,
  'add-sibling': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`,
  'edit': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>`,
  'delete': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>`,
  'view': `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>`,
}
</script>

<template>
  <Teleport to="body">
    <Transition name="context-menu">
      <div
        v-if="show"
        ref="menuRef"
        class="fixed z-[10000] min-w-[180px] bg-theme-secondary border border-theme rounded-lg shadow-xl py-1 overflow-hidden"
        :style="{ left: `${adjustedPosition.x}px`, top: `${adjustedPosition.y}px` }"
      >
        <template v-for="item in items" :key="item.id">
          <!-- Separator -->
          <div v-if="item.separator" class="my-1 border-t border-theme"></div>

          <!-- Menu item -->
          <button
            v-else
            @click="handleSelect(item)"
            :disabled="item.disabled"
            :class="[
              'w-full flex items-center gap-3 px-3 py-2 text-sm text-left transition-colors',
              item.disabled
                ? 'text-theme-muted cursor-not-allowed'
                : 'text-theme-primary hover:bg-theme-tertiary'
            ]"
          >
            <span v-if="item.icon" v-html="icons[item.icon]" class="flex-shrink-0 text-theme-muted"></span>
            <span>{{ item.label }}</span>
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.context-menu-enter-active {
  transition: all 0.15s ease-out;
}

.context-menu-leave-active {
  transition: all 0.1s ease-in;
}

.context-menu-enter-from,
.context-menu-leave-to {
  opacity: 0;
  transform: scale(0.95);
}
</style>
