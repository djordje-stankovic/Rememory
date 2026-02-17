<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useOnboarding, type OnboardingStep } from '../../composables/useOnboarding'

const props = defineProps<{
  step: OnboardingStep
  targetSelector?: string  // CSS selector for target element
  position?: 'top' | 'bottom' | 'left' | 'right'
  show?: boolean  // External control
}>()

const emit = defineEmits<{
  completed: []
}>()

const {
  currentStep,
  isVisible,
  completeStep,
  dismissAll,
  getStepInfo
} = useOnboarding()

const tooltipRef = ref<HTMLDivElement | null>(null)
const tooltipStyle = ref<Record<string, string>>({})
const arrowStyle = ref<Record<string, string>>({})

// Check if this tooltip should be shown
const shouldShow = computed(() => {
  if (props.show !== undefined) {
    return props.show && currentStep.value === props.step
  }
  return isVisible.value && currentStep.value === props.step
})

// Get step info
const info = computed(() => getStepInfo(props.step))

// Position the tooltip relative to target
const positionTooltip = () => {
  if (!props.targetSelector || !tooltipRef.value) return

  const target = document.querySelector(props.targetSelector)
  if (!target) return

  const targetRect = target.getBoundingClientRect()
  const tooltipRect = tooltipRef.value.getBoundingClientRect()
  const pos = props.position || 'bottom'
  const gap = 12 // Gap between tooltip and target
  const arrowSize = 8

  let top = 0
  let left = 0
  let arrowTop = ''
  let arrowLeft = ''
  let arrowTransform = ''

  switch (pos) {
    case 'top':
      top = targetRect.top - tooltipRect.height - gap
      left = targetRect.left + (targetRect.width - tooltipRect.width) / 2
      arrowTop = '100%'
      arrowLeft = '50%'
      arrowTransform = 'translateX(-50%) rotate(180deg)'
      break
    case 'bottom':
      top = targetRect.bottom + gap
      left = targetRect.left + (targetRect.width - tooltipRect.width) / 2
      arrowTop = `-${arrowSize}px`
      arrowLeft = '50%'
      arrowTransform = 'translateX(-50%)'
      break
    case 'left':
      top = targetRect.top + (targetRect.height - tooltipRect.height) / 2
      left = targetRect.left - tooltipRect.width - gap
      arrowTop = '50%'
      arrowLeft = '100%'
      arrowTransform = 'translateY(-50%) rotate(-90deg)'
      break
    case 'right':
      top = targetRect.top + (targetRect.height - tooltipRect.height) / 2
      left = targetRect.right + gap
      arrowTop = '50%'
      arrowLeft = `-${arrowSize}px`
      arrowTransform = 'translateY(-50%) rotate(90deg)'
      break
  }

  // Keep tooltip within viewport
  const padding = 16
  left = Math.max(padding, Math.min(left, window.innerWidth - tooltipRect.width - padding))
  top = Math.max(padding, Math.min(top, window.innerHeight - tooltipRect.height - padding))

  tooltipStyle.value = {
    top: `${top}px`,
    left: `${left}px`
  }

  arrowStyle.value = {
    top: arrowTop,
    left: arrowLeft,
    transform: arrowTransform
  }
}

// Handle complete action
const handleComplete = () => {
  completeStep(props.step)
  emit('completed')
}

// Handle dismiss all
const handleDismissAll = () => {
  dismissAll()
}

// Reposition on window resize
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  if (props.targetSelector) {
    positionTooltip()
    window.addEventListener('resize', positionTooltip)
    window.addEventListener('scroll', positionTooltip, true)

    // Watch for target element changes
    resizeObserver = new ResizeObserver(positionTooltip)
    const target = document.querySelector(props.targetSelector)
    if (target) {
      resizeObserver.observe(target)
    }
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', positionTooltip)
  window.removeEventListener('scroll', positionTooltip, true)
  resizeObserver?.disconnect()
})

// Reposition when visibility changes
watch(shouldShow, (show) => {
  if (show) {
    requestAnimationFrame(positionTooltip)
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="tooltip">
      <div
        v-if="shouldShow"
        ref="tooltipRef"
        class="fixed z-[9999] max-w-xs bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-xl shadow-2xl p-4"
        :style="tooltipStyle"
      >
        <!-- Arrow -->
        <div
          class="absolute w-0 h-0 border-8 border-transparent border-b-[var(--accent-bg)]"
          :style="arrowStyle"
        ></div>

        <!-- Content -->
        <div class="space-y-2">
          <h4 class="font-semibold text-sm">{{ info.title }}</h4>
          <p class="text-sm opacity-90">{{ info.description }}</p>
        </div>

        <!-- Actions -->
        <div class="flex items-center justify-between mt-3 pt-3 border-t border-white/20">
          <button
            @click="handleDismissAll"
            class="text-xs opacity-70 hover:opacity-100 transition-opacity"
          >
            Skip tutorial
          </button>
          <button
            @click="handleComplete"
            class="px-3 py-1.5 text-xs font-medium bg-white/20 hover:bg-white/30 rounded-lg transition-colors"
          >
            {{ info.action || 'Got it' }}
          </button>
        </div>

        <!-- Step indicator dots (optional) -->
        <div class="flex justify-center gap-1.5 mt-3">
          <div
            v-for="i in 5"
            :key="i"
            class="w-1.5 h-1.5 rounded-full transition-colors"
            :class="i === ['search-intro', 'tree-click', 'right-click', 'view-toggle', 'family-selector'].indexOf(step) + 1
              ? 'bg-white'
              : 'bg-white/30'"
          ></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.tooltip-enter-active,
.tooltip-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.tooltip-enter-from,
.tooltip-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
