import { ref, watch, computed } from 'vue'

const APPEARANCE_KEY = 'rememory-appearance'

// Default appearance settings
const defaultSettings = {
  nodeSize: 40, // radius in pixels
  maleColor: '#60a5fa', // blue
  femaleColor: '#f472b6', // pink
  neutralColor: '#9ca3af', // gray
  showParticles: true,
  particleCount: 60,
  useCurvedLines: true // true = curved bezier, false = straight T-junction
}

export type AppearanceSettings = typeof defaultSettings

// Shared state across all components
const settings = ref<AppearanceSettings>({ ...defaultSettings })
const isInitialized = ref(false)

export function useAppearance() {
  // Initialize from localStorage on first use
  if (!isInitialized.value) {
    const saved = localStorage.getItem(APPEARANCE_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        settings.value = { ...defaultSettings, ...parsed }
      } catch {
        // Invalid JSON, use defaults
      }
    }
    isInitialized.value = true
  }

  // Save to localStorage when settings change
  watch(settings, (newSettings) => {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(newSettings))
  }, { deep: true })

  // Individual computed properties for easier access
  const nodeSize = computed({
    get: () => settings.value.nodeSize,
    set: (val) => { settings.value.nodeSize = val }
  })

  const maleColor = computed({
    get: () => settings.value.maleColor,
    set: (val) => { settings.value.maleColor = val }
  })

  const femaleColor = computed({
    get: () => settings.value.femaleColor,
    set: (val) => { settings.value.femaleColor = val }
  })

  const neutralColor = computed({
    get: () => settings.value.neutralColor,
    set: (val) => { settings.value.neutralColor = val }
  })

  const showParticles = computed({
    get: () => settings.value.showParticles,
    set: (val) => { settings.value.showParticles = val }
  })

  const particleCount = computed({
    get: () => settings.value.particleCount,
    set: (val) => { settings.value.particleCount = val }
  })

  const useCurvedLines = computed({
    get: () => settings.value.useCurvedLines,
    set: (val) => { settings.value.useCurvedLines = val }
  })

  // Reset to defaults
  const resetToDefaults = () => {
    settings.value = { ...defaultSettings }
  }

  // Update a single setting
  const updateSetting = <K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => {
    settings.value[key] = value
  }

  return {
    settings,
    nodeSize,
    maleColor,
    femaleColor,
    neutralColor,
    showParticles,
    particleCount,
    useCurvedLines,
    resetToDefaults,
    updateSetting,
    defaultSettings
  }
}
