import { ref, watch, onMounted } from 'vue'

const THEME_KEY = 'rememory-theme'

// Shared state across all components
const isDark = ref(true) // Default to dark mode

export function useTheme() {
  onMounted(() => {
    // Load saved preference or default to dark
    const saved = localStorage.getItem(THEME_KEY)
    if (saved !== null) {
      isDark.value = saved === 'dark'
    }
    applyTheme()
  })

  const applyTheme = () => {
    if (isDark.value) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }

  watch(isDark, () => {
    localStorage.setItem(THEME_KEY, isDark.value ? 'dark' : 'light')
    applyTheme()
  })

  const toggleTheme = () => {
    isDark.value = !isDark.value
  }

  return {
    isDark,
    toggleTheme
  }
}
