<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  steps: { label: string; description?: string }[]
  currentStep: number
  allowSkip?: boolean
}>()

const emit = defineEmits<{
  (e: 'step-click', step: number): void
}>()

const progressPercentage = computed(() => {
  return ((props.currentStep - 1) / (props.steps.length - 1)) * 100
})
</script>

<template>
  <div class="stepper">
    <!-- Progress bar background -->
    <div class="relative">
      <!-- Background line -->
      <div class="absolute top-4 left-0 right-0 h-0.5 bg-theme-tertiary"></div>
      <!-- Progress line -->
      <div
        class="absolute top-4 left-0 h-0.5 bg-[var(--accent-bg)] transition-all duration-300"
        :style="{ width: `${progressPercentage}%` }"
      ></div>

      <!-- Step indicators -->
      <div class="relative flex justify-between">
        <div
          v-for="(step, index) in steps"
          :key="index"
          class="flex flex-col items-center"
          :class="{ 'cursor-pointer': allowSkip && index + 1 < currentStep }"
          @click="allowSkip && index + 1 < currentStep && emit('step-click', index + 1)"
        >
          <!-- Circle -->
          <div
            :class="[
              'w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-all duration-300 border-2',
              index + 1 < currentStep
                ? 'bg-[var(--accent-bg)] border-[var(--accent-bg)] text-[var(--accent-text)]'
                : index + 1 === currentStep
                  ? 'bg-theme-secondary border-[var(--accent-bg)] text-[var(--accent-bg)]'
                  : 'bg-theme-secondary border-theme text-theme-muted'
            ]"
          >
            <!-- Checkmark for completed steps -->
            <svg
              v-if="index + 1 < currentStep"
              class="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
            </svg>
            <!-- Number for current and future steps -->
            <span v-else>{{ index + 1 }}</span>
          </div>

          <!-- Label -->
          <div class="mt-2 text-center">
            <p
              :class="[
                'text-xs font-medium transition-colors',
                index + 1 <= currentStep ? 'text-theme-primary' : 'text-theme-muted'
              ]"
            >
              {{ step.label }}
            </p>
            <p
              v-if="step.description"
              class="text-[10px] text-theme-muted mt-0.5 hidden sm:block"
            >
              {{ step.description }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.stepper {
  padding: 0 1rem;
}
</style>
