<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import type { BuilderTool } from '../../types/treeBuilder'

const router = useRouter()
const { isLoggedIn } = useAuth()

// These props are kept for backwards compatibility but not used
defineProps<{
  isBuilderMode?: boolean
  activeTool?: BuilderTool
  showContributeModal?: boolean
}>()

// Keep emit definitions for backwards compatibility
defineEmits<{
  toggleBuilderMode: []
  setActiveTool: [tool: BuilderTool]
}>()

function goToSimpleBuilder() {
  router.push('/builder')
}
</script>

<template>
  <!-- Only show builder toolbar when logged in - positioned below nav bar -->
  <div
    v-if="isLoggedIn"
    class="absolute top-20 left-4 z-[1000] flex flex-col gap-2"
  >
    <!-- Builder Mode Button -->
    <button
      @click="goToSimpleBuilder"
      class="px-4 py-2.5 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:from-emerald-600 hover:to-teal-600 transition-all"
      title="Otvori builder mode za dodavanje osoba"
    >
      <svg class="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v12m6-6H6" />
      </svg>
      <span class="whitespace-nowrap">Builder Mode</span>
    </button>
  </div>
</template>
