<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'

const props = withDefaults(defineProps<{
  show: boolean
  title?: string
  maxHeight?: string
}>(), {
  maxHeight: '85vh'
})

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'close'): void
}>()

const sheetRef = ref<HTMLDivElement | null>(null)
const isDragging = ref(false)
const startY = ref(0)
const currentY = ref(0)
const sheetHeight = ref(0)

const close = () => {
  emit('update:show', false)
  emit('close')
}

// Handle drag to dismiss
const handleTouchStart = (e: TouchEvent) => {
  isDragging.value = true
  startY.value = e.touches[0].clientY
  currentY.value = 0
  if (sheetRef.value) {
    sheetHeight.value = sheetRef.value.offsetHeight
  }
}

const handleTouchMove = (e: TouchEvent) => {
  if (!isDragging.value) return
  const deltaY = e.touches[0].clientY - startY.value
  // Only allow dragging down
  if (deltaY > 0) {
    currentY.value = deltaY
    e.preventDefault()
  }
}

const handleTouchEnd = () => {
  if (!isDragging.value) return
  isDragging.value = false

  // If dragged more than 30% of sheet height, close it
  if (currentY.value > sheetHeight.value * 0.3) {
    close()
  }
  currentY.value = 0
}

// Handle escape key
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.show) {
    close()
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

// Prevent body scroll when open
watch(() => props.show, (show) => {
  if (show) {
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <Teleport to="body">
    <!-- Backdrop -->
    <Transition name="fade">
      <div
        v-if="show"
        class="fixed inset-0 bg-black/50 z-[9998] md:hidden"
        @click="close"
      ></div>
    </Transition>

    <!-- Sheet -->
    <Transition name="slide-up">
      <div
        v-if="show"
        ref="sheetRef"
        class="fixed inset-x-0 bottom-0 z-[9999] md:hidden bg-theme-secondary rounded-t-2xl shadow-2xl flex flex-col"
        :style="{
          maxHeight: maxHeight,
          transform: isDragging ? `translateY(${currentY}px)` : 'translateY(0)',
          transition: isDragging ? 'none' : 'transform 0.3s ease'
        }"
        @touchstart="handleTouchStart"
        @touchmove="handleTouchMove"
        @touchend="handleTouchEnd"
      >
        <!-- Handle bar -->
        <div class="flex justify-center py-3 flex-shrink-0">
          <div class="w-10 h-1 rounded-full bg-theme-muted"></div>
        </div>

        <!-- Header -->
        <div v-if="title" class="px-4 pb-3 border-b border-theme flex-shrink-0">
          <h3 class="text-lg font-semibold text-theme-primary">{{ title }}</h3>
        </div>

        <!-- Content -->
        <div class="flex-1 overflow-y-auto overscroll-contain">
          <slot></slot>
        </div>

        <!-- Footer slot -->
        <div v-if="$slots.footer" class="flex-shrink-0 border-t border-theme p-4">
          <slot name="footer"></slot>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: transform 0.3s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
  transform: translateY(100%);
}
</style>
