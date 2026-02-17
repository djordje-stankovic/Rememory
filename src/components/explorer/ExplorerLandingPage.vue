<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { User } from '../../types/user'
import type { Family, Person, Relationship } from '../../types'
import { formatFamilyName, getDisplayName } from '../../types'
import { useAuth } from '../../composables/useAuth'
import ExplorerSearchBar from './ExplorerSearchBar.vue'
import { useExplorerStore } from '../../stores/explorerStore'
import { storeToRefs } from 'pinia'
import { useDashboardStats, type QuizQuestion } from '../../composables/useDashboardStats'
import { useGamification } from '../../composables/useGamification'
import { TITLE_TIERS } from '../../types/gamification'
import { useSectionCollapse } from '../../composables/useSectionCollapse'
import { useFamilyInsights } from '../../composables/useFamilyInsights'

const { t } = useI18n()

const props = defineProps<{
  isLoggedIn: boolean
  currentUser: User | null
  allFamiliesData: Family[]
  allPersons: Person[]
  allRelationships: Relationship[]
  getFamilyNameById: (familyId: number | undefined) => string | undefined
  profilePictures?: Map<number, string>
}>()

const emit = defineEmits<{
  selectPerson: [personId: number]
  addPerson: [name: string]
  selectFamily: [familyId: number]
  createFamily: []
  logout: []
}>()

// Auth for family accesses
const { familyAccesses, currentPerson: authPerson } = useAuth()

// Use store for search persons
const explorerStore = useExplorerStore()
const { searchPersons } = storeToRefs(explorerStore)

// Local state
const searchQuery = ref('')
const showSearchResults = ref(false)
const showUserMenu = ref(false)

// User's own families (ones they have access to)
const userFamilies = computed(() => {
  if (!props.isLoggedIn) return []
  const accessibleIds = new Set(familyAccesses.value.map(a => a.familyId))
  return props.allFamiliesData
    .filter(f => f.id && accessibleIds.has(f.id))
    .map(f => ({
      ...f,
      displayName: formatFamilyName(f.name),
      memberCount: props.allPersons.filter(p => p.familyId === f.id).length,
      role: familyAccesses.value.find(a => a.familyId === f.id)?.role || 'viewer',
    }))
    .sort((a, b) => b.memberCount - a.memberCount)
})

// All families with member counts
const allFamiliesWithCounts = computed(() => {
  const accessibleIds = new Set(familyAccesses.value.map(a => a.familyId))
  return props.allFamiliesData
    .map(f => ({
      ...f,
      displayName: formatFamilyName(f.name),
      memberCount: props.allPersons.filter(p => p.familyId === f.id).length,
      hasAccess: f.id ? accessibleIds.has(f.id) : false,
    }))
    .filter(f => f.memberCount > 0)
    .sort((a, b) => b.memberCount - a.memberCount)
})

const getFamilyInitial = (name: string) => {
  return formatFamilyName(name).charAt(0).toUpperCase()
}

const handleSelectPerson = (personId: number) => {
  emit('selectPerson', personId)
}

const handleAddPerson = (name: string) => {
  emit('addPerson', name)
}

const handleLogout = () => {
  showUserMenu.value = false
  emit('logout')
}

const roleLabel = (role: string) => {
  if (role === 'owner') return t('roles.owner')
  if (role === 'contributor') return t('roles.contributor')
  return t('roles.viewer')
}

// ---- Famous Serbian Families (static showcase) ----

const famousFamilies = computed(() => [
  {
    name: 'Nemanjići',
    dbName: 'nemanjić',
    period: '1166 — 1371',
    desc: t('famous.nemanjici.desc'),
    members: t('famous.nemanjici.members'),
    initial: 'N',
    accentClass: 'famous-nemanjic',
  },
  {
    name: 'Karađorđevići',
    dbName: 'karađorđević',
    period: '1804 — 1945',
    desc: t('famous.karadjordjevici.desc'),
    members: t('famous.karadjordjevici.members'),
    initial: 'K',
    accentClass: 'famous-karadjordjevic',
  },
  {
    name: 'Obrenovići',
    dbName: 'obrenović',
    period: '1815 — 1903',
    desc: t('famous.obrenovici.desc'),
    members: t('famous.obrenovici.members'),
    initial: 'O',
    accentClass: 'famous-obrenovic',
  },
])

// Map famous family names to their DB IDs
const historicalFamilyIds = computed(() => {
  const map = new Map<string, number>()
  for (const f of props.allFamiliesData) {
    const lower = f.name.toLowerCase()
    if (['nemanjić', 'obrenović', 'karađorđević'].includes(lower) && f.id) {
      map.set(lower, f.id)
    }
  }
  return map
})

function openHistoricalFamily(dbName: string) {
  const familyId = historicalFamilyIds.value.get(dbName)
  if (familyId) emit('selectFamily', familyId)
}

// ---- Scoped data (only user's families) ----

const userFamilyIds = computed(() => {
  return new Set(userFamilies.value.map(f => f.id).filter((id): id is number => id != null))
})

const myPersons = computed(() => {
  if (!props.isLoggedIn) return props.allPersons
  const ids = userFamilyIds.value
  if (ids.size === 0) return []
  return props.allPersons.filter(p => p.familyId != null && ids.has(p.familyId))
})

const myRelationships = computed(() => {
  if (!props.isLoggedIn) return props.allRelationships
  const personIds = new Set(myPersons.value.map(p => p.id).filter((id): id is number => id != null))
  if (personIds.size === 0) return []
  return props.allRelationships.filter(r => personIds.has(r.personId1) || personIds.has(r.personId2))
})

const myFamilies = computed(() => {
  if (!props.isLoggedIn) return props.allFamiliesData
  const ids = userFamilyIds.value
  if (ids.size === 0) return []
  return props.allFamiliesData.filter(f => f.id != null && ids.has(f.id))
})

// ---- Dashboard Stats ----

const personsRef = computed(() => myPersons.value)
const relationshipsRef = computed(() => myRelationships.value)
const familiesRef = computed(() => myFamilies.value)

const {
  initAsync,
  overallCompleteness,
  topIncomplete,
  personCompleteness,
  todayEvents,
  thisWeekEvents,
  interviewQuestions,
  refreshInterviewQuestions,
  generateQuiz,
  timelineEvents,
  totalPersons,
  totalFamilies,
} = useDashboardStats(personsRef, relationshipsRef, familiesRef)

const hasDashboardData = computed(() => myPersons.value.length > 0)

// ---- Gamification ----

const gamification = useGamification(personsRef, relationshipsRef, personCompleteness, overallCompleteness)
const { sections, toggleSection } = useSectionCollapse()
const insights = useFamilyInsights(personsRef, relationshipsRef, personCompleteness)

onMounted(async () => {
  if (hasDashboardData.value) {
    await initAsync()
    await gamification.initAsync()
    gamification.checkForNewUnlocks()
    insights.loadFaceSimilarities()
  }
})

watch(() => props.allPersons.length, async (len) => {
  if (len > 0) {
    await initAsync()
    await gamification.initAsync()
    insights.loadFaceSimilarities()
  }
})

// ---- Quiz ----

const quizActive = ref(false)
const quizQuestions = ref<QuizQuestion[]>([])
const currentQuizIdx = ref(0)
const quizScore = ref(0)
const quizAnswered = ref(false)
const selectedAnswer = ref<number | null>(null)
const quizFinished = ref(false)
const quizNoQuestions = ref(false)
const highScore = ref(parseInt(localStorage.getItem('rememory-quiz-highscore') || '0', 10))

function startQuiz() {
  const q = generateQuiz(8)
  if (q.length === 0) {
    quizNoQuestions.value = true
    setTimeout(() => { quizNoQuestions.value = false }, 3000)
    return
  }
  quizQuestions.value = q
  currentQuizIdx.value = 0
  quizScore.value = 0
  quizAnswered.value = false
  selectedAnswer.value = null
  quizFinished.value = false
  quizNoQuestions.value = false
  quizActive.value = true
}

function answerQuiz(idx: number) {
  if (quizAnswered.value) return
  selectedAnswer.value = idx
  quizAnswered.value = true
  if (idx === quizQuestions.value[currentQuizIdx.value].correctIndex) {
    quizScore.value++
  }
}

function nextQuizQuestion() {
  if (currentQuizIdx.value < quizQuestions.value.length - 1) {
    currentQuizIdx.value++
    quizAnswered.value = false
    selectedAnswer.value = null
  } else {
    quizFinished.value = true
    if (quizScore.value > highScore.value) {
      highScore.value = quizScore.value
      localStorage.setItem('rememory-quiz-highscore', String(quizScore.value))
    }
  }
}

function resetQuiz() {
  quizActive.value = false
  quizFinished.value = false
}

// ---- Interview copy ----

const copiedInterview = ref(false)

async function copyInterviewQuestions() {
  const text = interviewQuestions.value
    .map((q, i) => `${i + 1}. ${q.question}`)
    .join('\n')
  await navigator.clipboard.writeText(text)
  gamification.trackInterviewCopy()
  copiedInterview.value = true
  setTimeout(() => { copiedInterview.value = false }, 2000)
}

// ---- Completeness expand ----

const showAllIncomplete = ref(false)

// ---- Level progression stepper ----

const visibleTiers = computed(() => {
  const currentLevel = gamification.currentTitle.value?.level ?? 0
  const result: Array<{
    tier: typeof TITLE_TIERS[0]
    state: 'achieved' | 'current' | 'next' | 'locked'
  }> = []

  let startLevel: number
  if (currentLevel <= 1) {
    startLevel = 1
  } else if (currentLevel >= 7) {
    startLevel = 5
  } else {
    startLevel = currentLevel - 1
  }

  for (let lvl = startLevel; lvl <= Math.min(startLevel + 3, 8); lvl++) {
    const tier = TITLE_TIERS.find(t => t.level === lvl)
    if (!tier) continue

    let state: 'achieved' | 'current' | 'next' | 'locked'
    if (lvl < currentLevel) state = 'achieved'
    else if (lvl === currentLevel) state = 'current'
    else if (lvl === currentLevel + 1) state = 'next'
    else state = 'locked'

    result.push({ tier, state })
  }

  return result
})

const displayedIncomplete = computed(() => {
  if (showAllIncomplete.value) {
    return [...personCompleteness.value]
      .filter(pc => pc.score < 100)
      .sort((a, b) => a.score - b.score)
  }
  return topIncomplete.value
})

const totalIncomplete = computed(() =>
  personCompleteness.value.filter(pc => pc.score < 100).length
)

// ---- Timeline decades ----

const timelineDecades = computed(() => {
  const decades = new Map<number, typeof timelineEvents.value>()
  for (const event of timelineEvents.value) {
    const decade = Math.floor(event.year / 10) * 10
    if (!decades.has(decade)) decades.set(decade, [])
    decades.get(decade)!.push(event)
  }
  return [...decades.entries()].sort((a, b) => a[0] - b[0])
})
</script>

<template>
  <div class="landing-page">
    <!-- ===== HEADER ===== -->
    <header class="lp-header">
      <div class="lp-header-bar">
        <!-- Left: Logo + title badge -->
        <div class="lp-header-left">
          <span class="lp-logo">rememory</span>
          <span v-if="isLoggedIn && gamification.currentTitle.value" class="lp-badge">
            {{ t(gamification.currentTitle.value.nameKey) }}
          </span>
        </div>

        <!-- Center: Search -->
        <div class="lp-header-center">
          <ExplorerSearchBar
            v-model="searchQuery"
            v-model:show-results="showSearchResults"
            :persons="searchPersons"
            :get-family-name-by-id="getFamilyNameById"
            :profile-pictures="profilePictures"
            variant="landing"
            @select-person="handleSelectPerson"
            @add-person="handleAddPerson"
          />
        </div>

        <!-- Right: Auth area -->
        <div class="lp-header-right">
          <template v-if="isLoggedIn">
            <span class="lp-greeting">
              {{ authPerson?.gender === 'female' ? t('header.greetingFemale') : t('header.greetingMale') }},
              <strong>{{ currentUser?.displayName?.split(' ')[0] }}</strong>
            </span>
            <div class="relative">
              <button
                @click="showUserMenu = !showUserMenu"
                class="lp-profile-btn"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </button>
              <div v-if="showUserMenu" class="lp-user-menu">
                <div class="lp-menu-header">
                  <p class="lp-menu-name">{{ currentUser?.displayName }}</p>
                  <p class="lp-menu-email">{{ currentUser?.email }}</p>
                </div>
                <router-link
                  to="/settings"
                  @click="showUserMenu = false"
                  class="lp-menu-item no-underline"
                >
                  {{ t('nav.settings') }}
                </router-link>
                <button @click="handleLogout" class="lp-menu-item lp-menu-danger">
                  {{ t('header.logout') }}
                </button>
              </div>
              <div v-if="showUserMenu" class="fixed inset-0 z-[-1]" @click="showUserMenu = false"></div>
            </div>
          </template>
          <template v-else>
            <router-link to="/login" class="lp-auth-link no-underline">{{ t('header.login') }}</router-link>
            <router-link to="/register" class="lp-auth-cta no-underline">{{ t('header.register') }}</router-link>
          </template>
        </div>
      </div>

      <!-- Sub-header: Level progress + medals -->
      <div v-if="isLoggedIn && hasDashboardData && visibleTiers.length > 0" class="lp-header-sub">
        <div class="lp-progress-track">
          <div
            v-for="(item, idx) in visibleTiers"
            :key="item.tier.level"
            class="lp-progress-step"
            :class="[item.state]"
          >
            <!-- Connector line -->
            <div
              v-if="idx > 0"
              class="lp-progress-line"
              :class="{ filled: item.state === 'achieved' || item.state === 'current' }"
            ></div>
            <!-- Dot -->
            <div class="lp-progress-dot">
              <svg v-if="item.state === 'achieved'" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              <svg v-else-if="item.state === 'locked'" class="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
              <span v-else class="lp-progress-num">{{ item.tier.level }}</span>
            </div>
            <!-- Name -->
            <span class="lp-progress-name">{{ t(item.tier.nameKey) }}</span>
            <!-- Tooltip -->
            <div class="lp-progress-tooltip">
              <template v-if="item.state === 'achieved'">
                <div class="lp-tt-title">
                  <svg class="w-3 h-3 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  {{ t(item.tier.nameKey) }}
                </div>
                <p class="lp-tt-desc">{{ t(item.tier.descKey) }}</p>
              </template>
              <template v-else-if="item.state === 'current'">
                <div class="lp-tt-title">
                  {{ t(item.tier.nameKey) }}
                  <span class="lp-tt-badge">{{ t('gamification.current') }}</span>
                </div>
                <p class="lp-tt-desc">{{ t(item.tier.descKey) }}</p>
                <div class="lp-tt-stats">
                  {{ gamification.kolena.value }} {{ gamification.kolena.value === 1 ? t('gamification.generationSingular') : t('gamification.generationPlural') }}
                  &middot; {{ overallCompleteness }}%
                </div>
              </template>
              <template v-else-if="item.state === 'next'">
                <div class="lp-tt-title">{{ t(item.tier.nameKey) }}</div>
                <p class="lp-tt-desc">{{ t(item.tier.descKey) }}</p>
                <div v-if="gamification.nextTitleHints.value.length > 0" class="lp-tt-hints">
                  <span v-for="(hint, i) in gamification.nextTitleHints.value" :key="i" class="lp-tt-hint">
                    &rarr; {{ hint }}
                  </span>
                </div>
                <div class="lp-tt-progress">
                  <div class="lp-tt-progress-track">
                    <div class="lp-tt-progress-fill" :style="{ width: gamification.titleProgress.value + '%' }"></div>
                  </div>
                  <span>{{ gamification.titleProgress.value }}%</span>
                </div>
              </template>
              <template v-else>
                <div class="lp-tt-title">
                  <svg class="w-3 h-3" style="color: var(--text-muted);" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                  </svg>
                  {{ t(item.tier.nameKey) }}
                </div>
                <p class="lp-tt-desc">
                  {{ t('gamification.unlockFirst', { name: gamification.nextTitle.value ? t(gamification.nextTitle.value.nameKey) : '' }) }}
                </p>
              </template>
            </div>
          </div>
        </div>

        <div class="lp-sub-sep"></div>

        <!-- Medal dots -->
        <div class="lp-medals-track">
          <div
            v-for="ach in gamification.achievements.value"
            :key="ach.def.id"
            class="lp-medal"
            :class="{ unlocked: ach.unlocked }"
          >
            <svg v-if="ach.unlocked" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <svg v-else class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
            <!-- Medal tooltip -->
            <div class="lp-medal-tooltip">
              <div class="lp-medal-tt-head">
                <span class="lp-medal-tt-name">{{ t(ach.def.nameKey) }}</span>
                <span v-if="ach.unlocked" class="lp-medal-tt-check">&#10003;</span>
              </div>
              <p class="lp-medal-tt-desc">{{ t(ach.def.descKey) }}</p>
              <div v-if="ach.progressMax && !ach.unlocked" class="lp-medal-tt-bar">
                <div class="lp-medal-tt-bar-track">
                  <div class="lp-medal-tt-bar-fill" :style="{ width: Math.min(100, ((ach.progress || 0) / ach.progressMax) * 100) + '%' }"></div>
                </div>
                <span class="lp-medal-tt-bar-text">{{ ach.progress || 0 }}/{{ ach.progressMax }}</span>
              </div>
            </div>
          </div>
          <span class="lp-medals-count">{{ gamification.unlockedCount.value }}/{{ gamification.achievements.value.length }}</span>
        </div>
      </div>
    </header>

    <!-- ===== MAIN ===== -->
    <main class="lp-main">

      <!-- GUEST HERO (no families in DB) -->
      <div v-if="!isLoggedIn && allFamiliesWithCounts.length === 0" class="lp-guest-hero">
        <div class="lp-guest-glow"></div>
        <h2 class="lp-guest-title">{{ t('landing.guestTitle') }}</h2>
        <p class="lp-guest-desc">{{ t('landing.guestDesc') }}</p>
        <div class="flex items-center gap-3 mt-6">
          <router-link to="/register" class="lp-cta-btn no-underline">
            {{ t('landing.guestCta') }}
          </router-link>
        </div>
        <p class="text-xs mt-3" style="color: var(--text-muted);">
          {{ t('landing.guestHaveAccount') }}
          <router-link to="/login" class="no-underline" style="color: var(--text-secondary);">{{ t('header.login') }}</router-link>
        </p>
      </div>

      <!-- LOGGED IN EMPTY STATE (no families) -->
      <div v-else-if="isLoggedIn && userFamilies.length === 0 && !hasDashboardData" class="lp-empty-state">
        <div class="lp-empty-icon">
          <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/>
          </svg>
        </div>
        <h3 class="lp-empty-title">{{ t('landing.emptyTitle') }}</h3>
        <p class="lp-empty-desc">
          {{ t('landing.emptyDesc') }}
        </p>
      </div>

      <!-- CONTENT AREA -->
      <div v-if="isLoggedIn || allFamiliesWithCounts.length > 0" class="lp-content">

        <!-- Stats strip (logged in with data) -->
        <div v-if="isLoggedIn && hasDashboardData" class="lp-stats">
          <div class="lp-stat">
            <span class="lp-stat-value">{{ totalPersons }}</span>
            <span class="lp-stat-label">{{ t('landing.statPersons') }}</span>
          </div>
          <div class="lp-stat">
            <span class="lp-stat-value">{{ totalFamilies }}</span>
            <span class="lp-stat-label">{{ t('landing.statFamilies') }}</span>
          </div>
          <div class="lp-stat">
            <span class="lp-stat-value">{{ overallCompleteness }}%</span>
            <span class="lp-stat-label">{{ t('landing.statCompleteness') }}</span>
          </div>
          <div class="lp-stat">
            <span class="lp-stat-value">{{ gamification.kolena.value }}</span>
            <span class="lp-stat-label">{{ t('landing.statGenerations') }}</span>
          </div>
        </div>

        <!-- ===== DASHBOARD GRID (logged in with data) ===== -->
        <div v-if="isLoggedIn && hasDashboardData" class="lp-grid">

          <!-- === MAIN COLUMN === -->
          <div class="lp-col-main">

            <!-- TODAY IN HISTORY -->
            <div v-if="todayEvents.length > 0 || thisWeekEvents.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('todayHistory')">
                <span class="section-label">{{ t('landing.todayInHistory') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.todayHistory }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.todayHistory }">
                <div class="history-card">
                  <div class="flex items-center gap-3 mb-4">
                    <div class="history-icon">
                      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"/>
                      </svg>
                    </div>
                    <div>
                      <p class="text-[11px] text-theme-muted">{{ t('landing.historySubtext') }}</p>
                    </div>
                  </div>
                  <div v-for="event in todayEvents" :key="`today-${event.person.id}-${event.type}`" class="history-event" @click="emit('selectPerson', event.person.id!)">
                    <div class="history-event-badge" :class="event.type === 'birthday' ? 'birthday' : 'memorial'">
                      <svg v-if="event.type === 'birthday'" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/>
                      </svg>
                      <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 2C10.34 2 9 4.69 9 8c0 2.48.76 4.63 1.88 5.86C10.96 14.54 11 15.27 11 16h2c0-.73.04-1.46.12-2.14C14.24 12.63 15 10.48 15 8c0-3.31-1.34-6-3-6z"/>
                      </svg>
                    </div>
                    <div class="flex-1 min-w-0">
                      <p class="text-sm font-medium text-theme-primary">{{ getDisplayName(event.person) }}</p>
                      <p class="text-xs text-theme-muted">
                        <template v-if="event.type === 'birthday'">
                          {{ event.person.gender === 'female' ? t('landing.birthdayFemale') : t('landing.birthdayMale') }}
                          <span class="font-semibold text-theme-secondary">{{ event.yearsAgo }} {{ event.yearsAgo === 1 ? t('landing.yearsAgo1') : event.yearsAgo < 5 ? t('landing.yearsAgo234') : t('landing.yearsAgo5plus') }}</span>
                        </template>
                        <template v-else>
                          {{ t('landing.deathPrefix') }} {{ event.yearsAgo }} {{ event.yearsAgo === 1 ? t('landing.yearsAgo1') : t('landing.yearsAgo5plus') }}
                          {{ event.person.gender === 'female' ? t('landing.deathFemale') : t('landing.deathMale') }} {{ t('landing.deathSuffix') }}
                        </template>
                      </p>
                    </div>
                  </div>
                  <div v-if="thisWeekEvents.length > 0" class="mt-4 pt-4 border-t border-[var(--border-color)]">
                    <p class="text-[11px] font-medium text-theme-muted uppercase tracking-wider mb-2">{{ t('landing.thisWeek') }}</p>
                    <div v-for="event in thisWeekEvents" :key="`week-${event.person.id}-${event.type}`"
                      class="flex items-center gap-2 py-1 cursor-pointer hover:opacity-80 transition-opacity"
                      @click="emit('selectPerson', event.person.id!)"
                    >
                      <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="event.type === 'birthday' ? 'bg-emerald-400' : 'bg-[var(--text-muted)]'"></span>
                      <span class="text-xs text-theme-secondary">{{ getDisplayName(event.person) }}</span>
                      <span class="text-[10px] text-theme-muted">({{ event.yearsAgo }} god.)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- OPEN TREE SHORTCUT -->
            <div v-if="isLoggedIn && userFamilies.length > 0" class="lp-section">
              <router-link
                to="/builder"
                class="dash-card dash-card-hover group flex items-center gap-4 no-underline"
              >
                <div class="w-12 h-12 rounded-xl bg-[var(--accent-bg)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                  <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446A9 9 0 1 1 12 3z M8 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M12 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M8 10v4M16 8v6M10 16l2-2M14 16l-2-2"/>
                  </svg>
                </div>
                <div class="flex-1 min-w-0">
                  <h4 class="text-sm font-semibold text-theme-primary">{{ t('landing.openTree') }}</h4>
                  <p class="text-xs text-theme-muted mt-0.5">
                    {{ userFamilies[0].displayName }}
                    &middot; {{ userFamilies[0].memberCount }} {{ userFamilies[0].memberCount === 1 ? t('landing.member1') : userFamilies[0].memberCount < 5 ? t('landing.member234') : t('landing.member5plus') }}
                  </p>
                </div>
                <svg class="w-5 h-5 text-theme-muted group-hover:text-theme-primary transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                </svg>
              </router-link>
            </div>

            <!-- COMPLETENESS -->
            <div v-if="hasDashboardData && topIncomplete.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('completeness')">
                <span class="section-label">{{ t('landing.fillGaps') }}</span>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-theme-muted">{{ overallCompleteness }}%</span>
                  <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.completeness }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                </div>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.completeness }">
                <div class="progress-bar-track">
                  <div
                    class="progress-bar-fill"
                    :class="overallCompleteness >= 75 ? 'bg-emerald-500' : overallCompleteness >= 50 ? 'bg-amber-500' : 'bg-rose-400'"
                    :style="{ width: overallCompleteness + '%' }"
                  ></div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  <div
                    v-for="pc in displayedIncomplete"
                    :key="pc.person.id"
                    class="dash-card dash-card-hover flex items-center gap-3 cursor-pointer"
                    @click="emit('selectPerson', pc.person.id!)"
                  >
                    <div class="relative w-12 h-12 shrink-0">
                      <svg viewBox="0 0 48 48" class="w-full h-full -rotate-90">
                        <circle cx="24" cy="24" r="18" fill="none" stroke="var(--border-color)" stroke-width="3" />
                        <circle
                          cx="24" cy="24" r="18" fill="none"
                          class="progress-ring-value"
                          :stroke="pc.score >= 75 ? '#10b981' : pc.score >= 50 ? '#f59e0b' : '#f87171'"
                          stroke-width="3"
                          stroke-linecap="round"
                          stroke-dasharray="113.1"
                          :stroke-dashoffset="113.1 * (1 - pc.score / 100)"
                        />
                      </svg>
                      <span class="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-theme-primary">
                        {{ pc.score }}%
                      </span>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5">
                        <span class="text-sm font-medium text-theme-primary truncate">{{ getDisplayName(pc.person) }}</span>
                        <span
                          v-if="pc.medal"
                          class="w-3 h-3 rounded-full shrink-0"
                          :class="{
                            'bg-yellow-400': pc.medal === 'gold',
                            'bg-gray-300': pc.medal === 'silver',
                            'bg-amber-600': pc.medal === 'bronze'
                          }"
                        ></span>
                      </div>
                      <p class="text-[11px] text-theme-muted mt-0.5 truncate">
                        {{ t('landing.missing') }} {{ pc.missing.slice(0, 3).join(', ') }}
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  v-if="totalIncomplete > 4"
                  @click="showAllIncomplete = !showAllIncomplete"
                  class="mt-3 text-xs text-theme-muted hover:text-theme-primary transition-colors"
                >
                  {{ showAllIncomplete ? t('landing.showLess') : t('landing.showAll', { count: totalIncomplete }) }}
                </button>
              </div>
            </div>

            <!-- TIMELINE -->
            <div v-if="hasDashboardData && timelineEvents.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('timeline')">
                <span class="section-label">{{ t('landing.timeline') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.timeline }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.timeline }">
                <div class="tl-container">
                  <div class="tl-line"></div>
                  <template v-for="(decade, dIdx) in timelineDecades" :key="decade[0]">
                    <div class="tl-decade" :class="dIdx > 0 ? 'mt-6' : ''">
                      <div class="tl-decade-label">{{ decade[0] }}</div>
                      <div class="tl-decade-dot"></div>
                    </div>
                    <div
                      v-for="event in decade[1]"
                      :key="`${event.person.id}-${event.type}-${event.year}`"
                      class="tl-event"
                      @click="emit('selectPerson', event.person.id!)"
                    >
                      <div class="tl-dot" :class="event.type === 'birth' ? 'birth' : 'death'"></div>
                      <div class="tl-content">
                        <span class="text-sm font-medium text-theme-primary">{{ getDisplayName(event.person) }}</span>
                        <span class="text-xs text-theme-muted ml-2">{{ event.label }}</span>
                      </div>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <!-- === SIDEBAR COLUMN === -->
          <div class="lp-col-side">

            <!-- DAILY PROMPT -->
            <div v-if="hasDashboardData && insights.dailyPrompt.value" class="lp-section">
              <div
                class="daily-prompt-card cursor-pointer"
                @click="emit('selectPerson', insights.dailyPrompt.value!.personId)"
              >
                <div class="flex items-center gap-3">
                  <div class="daily-prompt-icon">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
                    </svg>
                  </div>
                  <div class="flex-1 min-w-0">
                    <p class="text-[11px] font-medium text-theme-muted uppercase tracking-wider">{{ t('landing.dailyTask') }}</p>
                    <p class="text-sm text-theme-secondary mt-0.5">{{ insights.dailyPrompt.value.text }}</p>
                  </div>
                  <svg class="w-4 h-4 text-theme-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </div>
            </div>

            <!-- QUICK ACTIONS -->
            <div v-if="isLoggedIn" class="lp-section">
              <button class="collapse-header" @click="toggleSection('quickActions')">
                <span class="section-label">{{ t('landing.quickActions') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.quickActions }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.quickActions }">
                <div class="flex flex-wrap gap-2 mt-3">
                  <router-link to="/upload" class="action-pill no-underline">
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    {{ t('landing.uploadImages') }}
                  </router-link>
                  <router-link to="/documents" class="action-pill no-underline">
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    {{ t('landing.documents') }}
                  </router-link>
                  <router-link to="/settings" class="action-pill no-underline">
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    {{ t('nav.settings') }}
                  </router-link>
                </div>
              </div>
            </div>

            <!-- QUIZ -->
            <div v-if="hasDashboardData && totalPersons >= 2" class="lp-section">
              <button class="collapse-header" @click="toggleSection('quiz')">
                <span class="section-label">{{ t('landing.familyQuiz') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.quiz }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.quiz }">
                <div v-if="!quizActive" class="dash-card mt-3 text-center">
                  <div class="quiz-hero-icon">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M12 18h.01"/>
                    </svg>
                  </div>
                  <p class="text-sm text-theme-secondary mb-4">{{ t('landing.quizPrompt') }}</p>
                  <div class="flex items-center justify-center gap-4">
                    <button @click="startQuiz" class="quiz-start-btn">{{ t('landing.startQuiz') }}</button>
                    <span v-if="highScore > 0" class="text-xs text-theme-muted">{{ t('landing.highScore') }} {{ highScore }}/8</span>
                  </div>
                  <p v-if="quizNoQuestions" class="text-xs text-rose-500 mt-3">
                    {{ t('landing.noQuizData') }}
                  </p>
                </div>
                <div v-else-if="!quizFinished" class="dash-card mt-3">
                  <div class="flex items-center justify-between mb-4">
                    <div class="quiz-progress-pills">
                      <span
                        v-for="n in quizQuestions.length"
                        :key="n"
                        class="quiz-pill"
                        :class="{ 'active': n - 1 === currentQuizIdx, 'done': n - 1 < currentQuizIdx }"
                      ></span>
                    </div>
                    <span class="text-xs font-medium text-theme-muted">{{ quizScore }} {{ t('landing.correctAnswers') }}</span>
                  </div>
                  <p class="text-base font-medium text-theme-primary mb-5">{{ quizQuestions[currentQuizIdx].question }}</p>
                  <div class="space-y-2 mb-4">
                    <button
                      v-for="(opt, i) in quizQuestions[currentQuizIdx].options"
                      :key="i"
                      @click="answerQuiz(i)"
                      :disabled="quizAnswered"
                      class="quiz-opt"
                      :class="{
                        'quiz-correct': quizAnswered && i === quizQuestions[currentQuizIdx].correctIndex,
                        'quiz-wrong': quizAnswered && i === selectedAnswer && i !== quizQuestions[currentQuizIdx].correctIndex,
                        'quiz-dimmed': quizAnswered && i !== selectedAnswer && i !== quizQuestions[currentQuizIdx].correctIndex,
                      }"
                    >
                      {{ opt }}
                    </button>
                  </div>
                  <div v-if="quizAnswered" class="text-right">
                    <button @click="nextQuizQuestion" class="quiz-next-btn">
                      {{ currentQuizIdx < quizQuestions.length - 1 ? t('landing.nextQuestion') : t('landing.viewResult') }}
                    </button>
                  </div>
                </div>
                <div v-else class="dash-card mt-3 text-center">
                  <div class="quiz-result-score">{{ quizScore }}/{{ quizQuestions.length }}</div>
                  <p class="text-sm text-theme-muted mb-5">
                    {{ quizScore === quizQuestions.length ? t('landing.quizPerfect') : quizScore >= quizQuestions.length * 0.75 ? t('landing.quizGreat') : quizScore >= quizQuestions.length * 0.5 ? t('landing.quizGood') : t('landing.quizTryAgain') }}
                  </p>
                  <div class="flex items-center justify-center gap-3">
                    <button @click="startQuiz" class="quiz-start-btn">{{ t('landing.playAgain') }}</button>
                    <button @click="resetQuiz" class="quiz-close-btn">{{ t('landing.close') }}</button>
                  </div>
                  <p v-if="highScore > 0" class="text-xs text-theme-muted mt-3">{{ t('landing.highScore') }} {{ highScore }}/{{ quizQuestions.length }}</p>
                </div>
              </div>
            </div>

            <!-- INTERVIEW -->
            <div v-if="hasDashboardData && interviewQuestions.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('interview')">
                <span class="section-label">{{ t('landing.askElders') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.interview }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.interview }">
                <div class="section-head" style="margin-top: 8px;">
                  <span></span>
                  <div class="flex items-center gap-3">
                    <button @click="copyInterviewQuestions" class="section-action">
                      {{ copiedInterview ? t('landing.copied') : t('landing.copy') }}
                    </button>
                    <button @click="refreshInterviewQuestions" class="section-action">{{ t('landing.newQuestions') }}</button>
                  </div>
                </div>
                <div class="dash-card">
                  <p class="text-xs text-theme-muted mb-4">{{ t('landing.interviewDesc') }}</p>
                  <div class="space-y-3">
                    <div
                      v-for="(q, i) in interviewQuestions"
                      :key="i"
                      class="interview-row"
                      @click="emit('selectPerson', q.personId)"
                    >
                      <span class="interview-num">{{ i + 1 }}</span>
                      <p class="text-sm text-theme-secondary">{{ q.question }}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- INSIGHTS -->
            <div v-if="hasDashboardData && insights.allInsights.value.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('insights')">
                <span class="section-label">{{ t('landing.didYouKnow') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.insights }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.insights }">
                <div class="grid grid-cols-2 gap-3 mt-3">
                  <div
                    v-for="(item, i) in insights.displayedInsights.value"
                    :key="i"
                    class="insight-card"
                  >
                    <span class="text-[10px] font-medium text-theme-muted uppercase tracking-wider">{{ item.label }}</span>
                    <p class="text-sm font-medium text-theme-primary mt-1">{{ item.value }}</p>
                  </div>
                </div>
                <button
                  v-if="insights.allInsights.value.length > 4"
                  @click="insights.refreshInsights()"
                  class="mt-3 text-xs text-theme-muted hover:text-theme-primary transition-colors"
                >
                  {{ t('landing.showOthers') }}
                </button>
              </div>
            </div>

            <!-- FACE SIMILARITIES -->
            <div v-if="hasDashboardData && insights.facePairsLoaded.value && insights.facePairs.value.length > 0" class="lp-section">
              <button class="collapse-header" @click="toggleSection('faces')">
                <span class="section-label">{{ t('landing.familySimilarities') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.faces }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.faces }">
                <div class="space-y-2 mt-3">
                  <div
                    v-for="(pair, i) in insights.facePairs.value"
                    :key="i"
                    class="face-pair-card"
                  >
                    <div class="flex items-center gap-3 flex-1 min-w-0">
                      <div class="face-pair-avatars">
                        <div class="face-avatar" @click="emit('selectPerson', pair.person1.id!)">
                          {{ getDisplayName(pair.person1).charAt(0) }}
                        </div>
                        <div class="face-avatar" @click="emit('selectPerson', pair.person2.id!)">
                          {{ getDisplayName(pair.person2).charAt(0) }}
                        </div>
                      </div>
                      <div class="min-w-0">
                        <p class="text-sm text-theme-primary truncate">
                          <span class="cursor-pointer hover:underline" @click="emit('selectPerson', pair.person1.id!)">{{ getDisplayName(pair.person1) }}</span>
                          <span class="text-theme-muted mx-1">&amp;</span>
                          <span class="cursor-pointer hover:underline" @click="emit('selectPerson', pair.person2.id!)">{{ getDisplayName(pair.person2) }}</span>
                        </p>
                      </div>
                    </div>
                    <span class="face-pair-score">{{ Math.round(pair.similarity * 100) }}%</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- MIGRATION FLOW -->
            <div v-if="hasDashboardData && insights.migrationFlow.value.nodes.length >= 2" class="lp-section">
              <button class="collapse-header" @click="toggleSection('migration')">
                <span class="section-label">{{ t('landing.familyGeography') }}</span>
                <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.migration }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div class="collapse-body" :class="{ collapsed: sections.migration }">
                <div class="migration-flow">
                  <div
                    v-for="(node, i) in insights.migrationFlow.value.nodes"
                    :key="node.location"
                    class="migration-node-wrapper"
                  >
                    <div v-if="i > 0" class="migration-arrow">
                      <svg class="w-5 h-5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                    </div>
                    <div class="migration-node">
                      <div class="migration-node-dot"></div>
                      <div>
                        <p class="text-sm font-medium text-theme-primary">{{ node.location }}</p>
                        <p class="text-[10px] text-theme-muted">
                          {{ node.count }} {{ node.count === 1 ? t('landing.person1') : node.count < 5 ? t('landing.person234') : t('landing.person5plus') }}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ===== GUEST FAMILY LIST ===== -->
        <div v-if="!isLoggedIn && allFamiliesWithCounts.length > 0" class="lp-section">
          <span class="section-label">{{ t('landing.familyTreesGuest') }}</span>
          <div class="flex flex-wrap gap-2 mt-3">
            <button
              v-for="family in allFamiliesWithCounts"
              :key="family.id"
              @click="emit('selectFamily', family.id!)"
              class="px-4 py-2 text-sm border border-theme rounded-xl text-theme-secondary hover:text-theme-primary hover:border-theme-strong transition-all"
            >
              {{ family.displayName }}
              <span class="text-theme-muted ml-1 text-xs">{{ family.memberCount }}</span>
            </button>
          </div>
        </div>

        <!-- ===== FAMOUS SERBIAN FAMILIES (full width) ===== -->
        <div class="lp-section">
          <button class="collapse-header" @click="toggleSection('famousFamilies')">
            <span class="section-label">{{ t('landing.famousFamilies') }}</span>
            <div class="flex items-center gap-2">
              <span class="text-[11px] text-theme-muted">{{ t('landing.forInspiration') }}</span>
              <svg class="collapse-chevron" :class="{ 'rotate-180': !sections.famousFamilies }" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
            </div>
          </button>
          <div class="collapse-body" :class="{ collapsed: sections.famousFamilies }">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div
                v-for="fam in famousFamilies"
                :key="fam.name"
                class="famous-card cursor-pointer"
                :class="fam.accentClass"
                @click="openHistoricalFamily(fam.dbName)"
              >
                <div class="flex items-center gap-3 mb-3">
                  <div class="famous-initial" :class="fam.accentClass + '-bg'">{{ fam.initial }}</div>
                  <div>
                    <h4 class="text-sm font-semibold text-theme-primary" style="font-family: var(--font-serif);">{{ fam.name }}</h4>
                    <p class="text-[10px] text-theme-muted font-medium">{{ fam.period }}</p>
                  </div>
                </div>
                <p class="text-xs text-theme-secondary leading-relaxed mb-3">{{ fam.desc }}</p>
                <div class="flex items-center justify-between">
                  <p class="text-[10px] text-theme-muted">{{ fam.members }}</p>
                  <span class="text-[10px] text-[var(--accent-bg)] font-medium">{{ t('landing.viewTree') }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Guest sign-up nudge -->
        <div v-if="!isLoggedIn" class="text-center mt-6 mb-4">
          <p class="text-xs text-theme-muted mb-3">{{ t('landing.guestNudge') }}</p>
          <router-link
            to="/register"
            class="px-6 py-2.5 text-sm bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-xl hover:opacity-90 transition-opacity no-underline font-medium"
          >
            {{ t('landing.guestStart') }}
          </router-link>
        </div>
      </div>
    </main>

  </div>
</template>

<style scoped>
/* ===== Page layout ===== */
.landing-page {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary);
  overflow-y: auto;
  overflow-x: hidden;
}

/* ===== Header ===== */
.lp-header {
  position: sticky;
  top: 0;
  z-index: 50;
  background: var(--bg-primary);
  border-bottom: 1px solid var(--border-color);
  flex-shrink: 0;
}

.lp-header-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 24px;
  max-width: 80rem;
  margin: 0 auto;
  width: 100%;
}

.lp-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.lp-logo {
  font-family: var(--font-serif);
  font-size: 1.4rem;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.02em;
}

.lp-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(var(--accent-rgb, 99, 102, 241), 0.1);
  color: var(--accent-bg);
  white-space: nowrap;
}

.lp-header-center {
  flex: 1;
  max-width: 480px;
  min-width: 140px;
}

.lp-header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
  margin-left: auto;
}

.lp-greeting {
  font-size: 13px;
  color: var(--text-muted);
  white-space: nowrap;
}

.lp-greeting strong {
  color: var(--text-secondary);
}

.lp-profile-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-tertiary);
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  transition: all 0.15s ease;
  cursor: pointer;
}

.lp-profile-btn:hover {
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.lp-user-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  width: 200px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 14px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  z-index: 100;
}

.lp-menu-header {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-color);
}

.lp-menu-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 0;
}

.lp-menu-email {
  font-size: 11px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 0;
}

.lp-menu-item {
  display: block;
  width: 100%;
  padding: 8px 14px;
  font-size: 13px;
  color: var(--text-secondary);
  text-align: left;
  background: none;
  border: none;
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.lp-menu-item:hover {
  background: var(--bg-tertiary);
  color: var(--text-primary);
}

.lp-menu-danger {
  color: #f87171;
}

.lp-menu-danger:hover {
  color: #ef4444;
}

.lp-auth-link {
  font-size: 13px;
  color: var(--text-secondary);
  transition: color 0.15s;
}

.lp-auth-link:hover {
  color: var(--text-primary);
}

.lp-auth-cta {
  font-size: 13px;
  font-weight: 500;
  padding: 6px 16px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
  transition: opacity 0.15s;
}

.lp-auth-cta:hover {
  opacity: 0.85;
}

/* ===== Header sub-bar (progress + medals) ===== */
.lp-header-sub {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 6px 24px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-secondary);
}

.lp-progress-track {
  display: flex;
  align-items: flex-start;
  gap: 0;
}

.lp-progress-step {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 60px;
  cursor: default;
}

.lp-progress-line {
  position: absolute;
  top: 12px;
  left: calc(-50% + 12px);
  right: calc(50% + 12px);
  height: 2px;
  background: var(--border-color);
  border-radius: 1px;
  z-index: 0;
}

.lp-progress-line.filled {
  background: var(--accent-bg);
}

.lp-progress-dot {
  position: relative;
  z-index: 1;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--border-color);
  background: var(--bg-primary);
  color: var(--text-muted);
  transition: all 0.2s ease;
}

.lp-progress-num {
  font-size: 9px;
  font-weight: 700;
  color: inherit;
}

.lp-progress-step.achieved .lp-progress-dot {
  background: rgba(16, 185, 129, 0.1);
  border-color: #10b981;
  color: #10b981;
}

.lp-progress-step.current .lp-progress-dot {
  border-color: var(--accent-bg);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb, 99, 102, 241), 0.15);
  color: var(--accent-bg);
}

.lp-progress-step.next .lp-progress-dot {
  border-color: var(--border-color);
  color: var(--text-muted);
}

.lp-progress-step.locked .lp-progress-dot {
  opacity: 0.35;
  border-style: dashed;
}

.lp-progress-name {
  font-size: 9px;
  font-weight: 600;
  color: var(--text-muted);
  text-align: center;
  white-space: nowrap;
  transition: color 0.2s;
}

.lp-progress-step.current .lp-progress-name {
  color: var(--text-primary);
  font-size: 10px;
}

.lp-progress-step.achieved .lp-progress-name {
  color: #10b981;
}

.lp-progress-step.locked .lp-progress-name {
  opacity: 0.35;
}

/* Progress tooltip */
.lp-progress-tooltip {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%) translateY(4px);
  width: 190px;
  padding: 10px 12px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
  z-index: 100;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.lp-progress-step:hover .lp-progress-tooltip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
  pointer-events: auto;
}

.lp-progress-step:hover .lp-progress-dot {
  transform: scale(1.15);
}

.lp-tt-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 3px;
}

.lp-tt-badge {
  font-size: 9px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--accent-rgb, 99, 102, 241), 0.12);
  color: var(--accent-bg);
}

.lp-tt-desc {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
  margin: 0;
}

.lp-tt-stats {
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px solid var(--border-color);
}

.lp-tt-hints {
  margin-top: 5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.lp-tt-hint {
  font-size: 10px;
  color: var(--text-secondary);
}

.lp-tt-progress {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px solid var(--border-color);
}

.lp-tt-progress-track {
  flex: 1;
  height: 4px;
  background: var(--bg-tertiary);
  border-radius: 2px;
  overflow: hidden;
}

.lp-tt-progress-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--accent-bg);
  transition: width 0.4s ease-out;
}

.lp-tt-progress span {
  font-size: 10px;
  color: var(--text-muted);
  font-weight: 600;
  flex-shrink: 0;
}

/* Sub-bar separator */
.lp-sub-sep {
  width: 1px;
  height: 20px;
  background: var(--border-color);
  flex-shrink: 0;
}

/* Medal dots in header */
.lp-medals-track {
  display: flex;
  align-items: center;
  gap: 3px;
}

.lp-medal {
  position: relative;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-tertiary);
  color: var(--text-muted);
  border: 1.5px solid var(--border-color);
  opacity: 0.35;
  transition: all 0.2s ease;
  cursor: default;
}

.lp-medal.unlocked {
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
  border-color: #10b981;
  opacity: 1;
}

.lp-medal:hover {
  opacity: 1;
  transform: scale(1.2);
  z-index: 10;
}

.lp-medals-count {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-muted);
  margin-left: 4px;
  white-space: nowrap;
}

/* Medal tooltip */
.lp-medal-tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%) translateY(4px);
  width: 170px;
  padding: 8px 10px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
  z-index: 100;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.lp-medal:hover .lp-medal-tooltip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

.lp-medal-tt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.lp-medal-tt-name {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-primary);
}

.lp-medal-tt-check {
  font-size: 11px;
  color: #10b981;
  font-weight: 700;
}

.lp-medal-tt-desc {
  font-size: 10px;
  color: var(--text-muted);
  line-height: 1.4;
  margin: 0;
}

.lp-medal-tt-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 5px;
}

.lp-medal-tt-bar-track {
  flex: 1;
  height: 3px;
  background: var(--bg-tertiary);
  border-radius: 2px;
  overflow: hidden;
}

.lp-medal-tt-bar-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--text-muted);
  transition: width 0.4s ease-out;
}

.lp-medal-tt-bar-text {
  font-size: 9px;
  color: var(--text-muted);
  font-weight: 600;
  flex-shrink: 0;
}

/* ===== Main content ===== */
.lp-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

/* ===== Guest hero ===== */
.lp-guest-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 24px 60px;
  text-align: center;
}

.lp-guest-glow {
  position: absolute;
  top: -40px;
  left: 50%;
  transform: translateX(-50%);
  width: 400px;
  height: 280px;
  background: radial-gradient(ellipse, var(--accent-bg) 0%, transparent 70%);
  opacity: 0.04;
  pointer-events: none;
}

.lp-guest-title {
  font-family: var(--font-serif);
  font-size: 2rem;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.02em;
  margin: 0 0 8px;
}

.lp-guest-desc {
  font-size: 14px;
  color: var(--text-muted);
  max-width: 360px;
  margin: 0;
}

.lp-cta-btn {
  display: inline-block;
  padding: 12px 28px;
  font-size: 14px;
  font-weight: 500;
  background: var(--accent-bg);
  color: var(--accent-text);
  border-radius: 14px;
  transition: opacity 0.15s;
}

.lp-cta-btn:hover {
  opacity: 0.85;
}

/* ===== Logged-in empty state ===== */
.lp-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 60px 24px 40px;
  text-align: center;
}

.lp-empty-icon {
  width: 64px;
  height: 64px;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-tertiary);
  color: var(--text-muted);
}

.lp-empty-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  font-family: var(--font-serif);
  margin: 16px 0 0;
}

.lp-empty-desc {
  font-size: 13px;
  color: var(--text-muted);
  max-width: 360px;
  margin: 8px 0 0;
}

/* ===== Content area ===== */
.lp-content {
  max-width: 72rem;
  width: 100%;
  margin: 0 auto;
  padding: 20px 24px 48px;
}

/* ===== Stats strip ===== */
.lp-stats {
  display: flex;
  gap: 12px;
  margin-bottom: 24px;
}

.lp-stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 14px 12px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 14px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
}

.lp-stat-value {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
  font-family: var(--font-serif);
  letter-spacing: -0.02em;
}

.lp-stat-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-muted);
  margin-top: 2px;
}

/* ===== Dashboard grid ===== */
.lp-grid {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: 24px;
  margin-bottom: 24px;
}

@media (max-width: 900px) {
  .lp-grid {
    grid-template-columns: 1fr;
  }
}

.lp-col-main {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

.lp-col-side {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

.lp-section {
  /* No extra styling - just a wrapper */
}

/* ===== Section headers ===== */
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: 0.01em;
}

.section-action {
  font-size: 12px;
  color: var(--text-muted);
  transition: color 0.15s;
}

.section-action:hover {
  color: var(--text-primary);
}

/* ===== Collapsible Sections ===== */
.collapse-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0;
  margin-bottom: 8px;
  cursor: pointer;
  background: none;
  border: none;
  text-align: left;
}

.collapse-header:hover .section-label {
  color: var(--accent-bg);
}

.collapse-chevron {
  width: 16px;
  height: 16px;
  color: var(--text-muted);
  transition: transform 0.25s ease;
  flex-shrink: 0;
}

.collapse-body {
  max-height: 2000px;
  overflow: hidden;
  transition: max-height 0.35s ease, opacity 0.25s ease;
  opacity: 1;
}

.collapse-body.collapsed {
  max-height: 0;
  opacity: 0;
  margin: 0;
}

/* ===== Base card ===== */
.dash-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03), 0 4px 12px rgba(0, 0, 0, 0.015);
  transition: box-shadow 0.25s ease, transform 0.25s ease, border-color 0.25s ease;
}

.dash-card-hover:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.03);
  border-color: var(--border-strong);
}

/* ===== Today in History ===== */
.history-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--accent-bg);
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03), 0 4px 12px rgba(0, 0, 0, 0.015);
}

.history-icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--bg-tertiary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  flex-shrink: 0;
}

.history-event {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin-top: 8px;
  border-radius: 12px;
  background: var(--bg-tertiary);
  cursor: pointer;
  transition: background 0.15s ease;
}

.history-event:hover {
  background: var(--bg-secondary);
}

.history-event-badge {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.history-event-badge.birthday {
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}

.history-event-badge.memorial {
  background: var(--bg-secondary);
  color: var(--text-muted);
}

/* ===== Famous Families ===== */
.famous-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  padding: 20px;
  position: relative;
  overflow: hidden;
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}

.famous-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
}

.famous-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
}

.famous-nemanjic::before { background: linear-gradient(90deg, #b91c1c, #d97706); }
.famous-karadjordjevic::before { background: linear-gradient(90deg, #1d4ed8, #6d28d9); }
.famous-obrenovic::before { background: linear-gradient(90deg, #047857, #0284c7); }

.famous-initial {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 700;
  flex-shrink: 0;
}

.famous-nemanjic-bg { background: rgba(185, 28, 28, 0.1); color: #b91c1c; }
.famous-karadjordjevic-bg { background: rgba(29, 78, 216, 0.1); color: #1d4ed8; }
.famous-obrenovic-bg { background: rgba(4, 120, 87, 0.1); color: #047857; }

/* ===== Action pills ===== */
.action-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  font-size: 13px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  color: var(--text-secondary);
  transition: all 0.15s ease;
  background: var(--bg-primary);
}

.action-pill:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

/* ===== Progress bar ===== */
.progress-bar-track {
  width: 100%;
  height: 6px;
  background: var(--bg-tertiary);
  border-radius: 3px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 3px;
  transition: width 0.6s ease-out;
}

.progress-ring-value {
  transition: stroke-dashoffset 0.6s ease-out;
}

/* ===== Interview ===== */
.interview-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.interview-row:hover {
  background: var(--bg-tertiary);
}

.interview-num {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: var(--bg-tertiary);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

/* ===== Quiz ===== */
.quiz-hero-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: var(--bg-tertiary);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px;
  color: var(--text-muted);
}

.quiz-start-btn {
  padding: 10px 20px;
  font-size: 14px;
  font-weight: 500;
  background: var(--accent-bg);
  color: var(--accent-text);
  border-radius: 12px;
  transition: opacity 0.15s;
}

.quiz-start-btn:hover { opacity: 0.85; }

.quiz-close-btn {
  padding: 10px 20px;
  font-size: 14px;
  font-weight: 500;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  color: var(--text-secondary);
  transition: all 0.15s;
}

.quiz-close-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.quiz-next-btn {
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 500;
  background: var(--accent-bg);
  color: var(--accent-text);
  border-radius: 10px;
  transition: opacity 0.15s;
}

.quiz-next-btn:hover { opacity: 0.85; }

.quiz-progress-pills {
  display: flex;
  gap: 4px;
}

.quiz-pill {
  width: 24px;
  height: 4px;
  border-radius: 2px;
  background: var(--bg-tertiary);
  transition: all 0.2s ease;
}

.quiz-pill.active {
  background: var(--accent-bg);
  width: 32px;
}

.quiz-pill.done {
  background: #10b981;
}

.quiz-opt {
  display: block;
  width: 100%;
  text-align: left;
  padding: 14px 18px;
  font-size: 14px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-primary);
  color: var(--text-secondary);
  transition: all 0.15s ease;
  cursor: pointer;
}

.quiz-opt:not(:disabled):hover {
  border-color: var(--accent-bg);
  color: var(--text-primary);
  transform: translateX(3px);
}

.quiz-opt:disabled {
  cursor: default;
}

.quiz-correct {
  border-color: #10b981 !important;
  background: rgba(16, 185, 129, 0.08) !important;
  color: #059669 !important;
}

.quiz-wrong {
  border-color: #f43f5e !important;
  background: rgba(244, 63, 94, 0.08) !important;
  color: #e11d48 !important;
}

.quiz-dimmed {
  opacity: 0.5;
}

.quiz-result-score {
  font-family: var(--font-serif);
  font-size: 3rem;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: -0.03em;
  line-height: 1;
  margin-bottom: 8px;
}

/* ===== Timeline ===== */
.tl-container {
  position: relative;
  padding-left: 40px;
  margin-top: 16px;
}

.tl-line {
  position: absolute;
  left: 15px;
  top: 6px;
  bottom: 6px;
  width: 2px;
  background: var(--border-color);
  border-radius: 1px;
}

.tl-decade {
  position: relative;
  margin-bottom: 8px;
}

.tl-decade-label {
  position: absolute;
  left: -40px;
  width: 30px;
  text-align: right;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  line-height: 1;
  top: 2px;
}

.tl-decade-dot {
  position: absolute;
  left: -28px;
  top: 2px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--border-color);
}

.tl-event {
  position: relative;
  padding: 6px 0;
  cursor: pointer;
}

.tl-event:hover .tl-content span:first-child {
  color: var(--accent-bg);
}

.tl-event:hover .tl-dot {
  transform: scale(1.3);
}

.tl-dot {
  position: absolute;
  left: -30px;
  top: 10px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 3px solid;
  transition: transform 0.2s ease;
}

.tl-dot.birth {
  background: #34d399;
  border-color: #10b981;
}

.tl-dot.death {
  background: var(--bg-tertiary);
  border-color: var(--text-muted);
}

.tl-content {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0;
}

/* ===== Daily Prompt ===== */
.daily-prompt-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--accent-bg);
  border-radius: 12px;
  padding: 14px 16px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.daily-prompt-card:hover {
  border-color: var(--accent-bg);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.daily-prompt-icon {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: rgba(var(--accent-rgb, 99, 102, 241), 0.1);
  color: var(--accent-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* ===== Insights ===== */
.insight-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  padding: 14px 16px;
}

/* ===== Face Similarity ===== */
.face-pair-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
}

.face-pair-avatars {
  display: flex;
  flex-shrink: 0;
}

.face-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--bg-tertiary);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--bg-primary);
  cursor: pointer;
  transition: background 0.15s;
}

.face-avatar:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
}

.face-avatar + .face-avatar {
  margin-left: -10px;
}

.face-pair-score {
  font-size: 14px;
  font-weight: 700;
  color: var(--accent-bg);
  flex-shrink: 0;
  font-family: var(--font-serif);
}

/* ===== Migration Flow ===== */
.migration-flow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 12px;
}

.migration-node-wrapper {
  display: flex;
  align-items: center;
  gap: 4px;
}

.migration-arrow {
  flex-shrink: 0;
  opacity: 0.5;
}

.migration-node {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 10px;
}

.migration-node-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent-bg);
  flex-shrink: 0;
}

/* ===== Responsive ===== */
@media (max-width: 640px) {
  .lp-header-bar {
    padding: 8px 12px;
    gap: 8px;
  }

  .lp-greeting {
    display: none;
  }

  .lp-header-sub {
    padding: 6px 12px;
    gap: 10px;
    overflow-x: auto;
  }

  .lp-content {
    padding: 16px 12px 40px;
  }

  .lp-stats {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .lp-guest-hero {
    padding: 50px 16px 40px;
  }

  .lp-guest-title {
    font-size: 1.5rem;
  }
}
</style>
