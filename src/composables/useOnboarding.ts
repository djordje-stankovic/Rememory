import { ref, computed } from 'vue'

const STORAGE_KEY = 'rememory-onboarding'

// Onboarding steps definition
export type OnboardingStep =
  | 'search-intro'      // First step: how to search/start
  | 'tree-click'        // Click on person to see details
  | 'right-click'       // Right-click to add relatives
  | 'view-toggle'       // Switch between tree/map views
  | 'family-selector'   // Switch between families

interface OnboardingState {
  completedSteps: OnboardingStep[]
  dismissed: boolean // User chose to skip all onboarding
  firstVisit: boolean
}

// Default state
const defaultState: OnboardingState = {
  completedSteps: [],
  dismissed: false,
  firstVisit: true
}

// Load state from localStorage
function loadState(): OnboardingState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return { ...defaultState, ...JSON.parse(stored) }
    }
  } catch (e) {
    console.warn('Failed to load onboarding state:', e)
  }
  return { ...defaultState }
}

// Save state to localStorage
function saveState(state: OnboardingState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('Failed to save onboarding state:', e)
  }
}

// Singleton state
const state = ref<OnboardingState>(loadState())
const currentStep = ref<OnboardingStep | null>(null)
const isVisible = ref(false)

export function useOnboarding() {
  // Check if a step has been completed
  const isStepCompleted = (step: OnboardingStep): boolean => {
    return state.value.completedSteps.includes(step)
  }

  // Check if onboarding is dismissed
  const isDismissed = computed(() => state.value.dismissed)

  // Check if this is first visit
  const isFirstVisit = computed(() => state.value.firstVisit)

  // Mark a step as completed
  const completeStep = (step: OnboardingStep): void => {
    if (!state.value.completedSteps.includes(step)) {
      state.value.completedSteps.push(step)
      saveState(state.value)
    }
    // Hide tooltip after completing
    if (currentStep.value === step) {
      hideTooltip()
    }
  }

  // Show a tooltip for a step (only if not completed and not dismissed)
  const showStep = (step: OnboardingStep): boolean => {
    if (state.value.dismissed || isStepCompleted(step)) {
      return false
    }
    currentStep.value = step
    isVisible.value = true
    return true
  }

  // Hide current tooltip
  const hideTooltip = (): void => {
    isVisible.value = false
    currentStep.value = null
  }

  // Dismiss all onboarding
  const dismissAll = (): void => {
    state.value.dismissed = true
    hideTooltip()
    saveState(state.value)
  }

  // Mark first visit as complete
  const completeFirstVisit = (): void => {
    state.value.firstVisit = false
    saveState(state.value)
  }

  // Reset onboarding (for testing)
  const reset = (): void => {
    state.value = { ...defaultState }
    saveState(state.value)
  }

  // Get step info
  const stepInfo: Record<OnboardingStep, { title: string; description: string; action?: string }> = {
    'search-intro': {
      title: 'Welcome to Rememory!',
      description: 'Search for a person by name, or start building your family tree.',
      action: 'Got it'
    },
    'tree-click': {
      title: 'View Person Details',
      description: 'Click on any person to see their full profile, photos, and stories.',
      action: 'Got it'
    },
    'right-click': {
      title: 'Add Relatives Quickly',
      description: 'Right-click on a person to add their parents, children, spouse, or siblings.',
      action: 'Got it'
    },
    'view-toggle': {
      title: 'Multiple Views',
      description: 'Switch between Tree view and Map view to explore your family in different ways.',
      action: 'Got it'
    },
    'family-selector': {
      title: 'Switch Families',
      description: 'Use the family selector at the bottom to switch between different family trees.',
      action: 'Got it'
    }
  }

  const getStepInfo = (step: OnboardingStep) => stepInfo[step]

  return {
    // State
    currentStep,
    isVisible,
    isDismissed,
    isFirstVisit,

    // Methods
    isStepCompleted,
    showStep,
    completeStep,
    hideTooltip,
    dismissAll,
    completeFirstVisit,
    reset,
    getStepInfo
  }
}
