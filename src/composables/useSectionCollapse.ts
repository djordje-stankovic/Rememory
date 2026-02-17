import { reactive, watch } from 'vue'

const LS_KEY = 'rememory-explorer-sections'

// true = collapsed (hidden)
const DEFAULT_STATE: Record<string, boolean> = {
  // Existing sections — expanded by default
  todayHistory: false,
  familyTrees: false,
  famousFamilies: false,
  quickActions: false,
  completeness: false,
  interview: false,
  quiz: false,
  timeline: false,
  // New sections — collapsed by default
  status: true,
  insights: true,
  faces: true,
  migration: true,
  dailyPrompt: false, // small, keep visible
}

// Singleton state — shared across all usages
let initialized = false
const state = reactive<Record<string, boolean>>({ ...DEFAULT_STATE })

function loadFromStorage() {
  if (initialized) return
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, boolean>
      // Merge: saved overrides defaults, but new keys get defaults
      for (const key of Object.keys(DEFAULT_STATE)) {
        if (key in saved) state[key] = saved[key]
      }
    }
  } catch { /* ignore corrupt data */ }
  initialized = true
}

function saveToStorage() {
  localStorage.setItem(LS_KEY, JSON.stringify({ ...state }))
}

// Auto-persist on change
watch(state, saveToStorage, { deep: true })

export function useSectionCollapse() {
  loadFromStorage()

  function isCollapsed(sectionId: string): boolean {
    return state[sectionId] ?? false
  }

  function toggleSection(sectionId: string) {
    state[sectionId] = !isCollapsed(sectionId)
  }

  function setCollapsed(sectionId: string, value: boolean) {
    state[sectionId] = value
  }

  return {
    sections: state,
    isCollapsed,
    toggleSection,
    setCollapsed,
  }
}
