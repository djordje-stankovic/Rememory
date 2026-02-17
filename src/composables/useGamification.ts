import { ref, computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Person, Relationship } from '../types'
import { TITLE_TIERS, ACHIEVEMENTS, type TitleTier, type AchievementState, type AchievementId } from '../types/gamification'
import type { PersonCompleteness } from './useDashboardStats'
import { db } from '../db'
import { useToastStore } from '../stores/toastStore'

// ---- Generation Depth ----

/**
 * Calculate maximum generation depth (kolena) by DFS from root ancestors.
 * Kolena = number of parent-child edges from root to deepest descendant.
 */
function calculateMaxGenerationDepth(
  persons: Person[],
  relationships: Relationship[],
): number {
  const personIds = new Set<number>()
  for (const p of persons) {
    if (p.id != null) personIds.add(p.id)
  }

  // Build parent -> children adjacency list
  const childrenOf = new Map<number, number[]>()
  const hasParent = new Set<number>()

  for (const rel of relationships) {
    if (rel.type === 'parent') {
      // personId1 IS parent OF personId2
      if (personIds.has(rel.personId1) && personIds.has(rel.personId2)) {
        if (!childrenOf.has(rel.personId1)) childrenOf.set(rel.personId1, [])
        childrenOf.get(rel.personId1)!.push(rel.personId2)
        hasParent.add(rel.personId2)
      }
    } else if (rel.type === 'child') {
      // personId1 IS child OF personId2 (so personId2 is parent)
      if (personIds.has(rel.personId1) && personIds.has(rel.personId2)) {
        if (!childrenOf.has(rel.personId2)) childrenOf.set(rel.personId2, [])
        childrenOf.get(rel.personId2)!.push(rel.personId1)
        hasParent.add(rel.personId1)
      }
    }
  }

  // Find roots: persons with no parents
  const roots = [...personIds].filter(id => !hasParent.has(id))

  // DFS to find max depth
  let maxDepth = 0

  function dfs(nodeId: number, depth: number, visited: Set<number>) {
    if (visited.has(nodeId)) return
    visited.add(nodeId)
    if (depth > maxDepth) maxDepth = depth
    const children = childrenOf.get(nodeId)
    if (children) {
      for (const childId of children) {
        dfs(childId, depth + 1, visited)
      }
    }
  }

  const visited = new Set<number>()
  for (const rootId of roots) {
    dfs(rootId, 0, visited)
  }

  return maxDepth
}

// ---- Title Logic ----

function determineTitleTier(kolena: number, completeness: number): TitleTier | null {
  // Iterate from highest to lowest, return first where both conditions are met
  for (let i = TITLE_TIERS.length - 1; i >= 0; i--) {
    const tier = TITLE_TIERS[i]
    if (kolena >= tier.minKolena && completeness >= tier.minCompleteness) {
      return tier
    }
  }
  return null
}

function getNextTitleTier(current: TitleTier | null): TitleTier | null {
  if (!current) return TITLE_TIERS[0] // First tier is next if none achieved
  const nextLevel = current.level + 1
  return TITLE_TIERS.find(t => t.level === nextLevel) ?? null
}

// ---- localStorage Keys ----

const LS_ACHIEVEMENTS_SEEN = 'rememory-achievements-seen'
const LS_TITLE_SEEN_LEVEL = 'rememory-title-seen-level'
const LS_INTERVIEW_COPY_COUNT = 'rememory-interview-copy-count'
const LS_QUIZ_HIGHSCORE = 'rememory-quiz-highscore'

function getSeenAchievements(): Set<AchievementId> {
  try {
    const raw = localStorage.getItem(LS_ACHIEVEMENTS_SEEN)
    if (raw) return new Set(JSON.parse(raw) as AchievementId[])
  } catch { /* ignore */ }
  return new Set()
}

function saveSeenAchievements(seen: Set<AchievementId>) {
  localStorage.setItem(LS_ACHIEVEMENTS_SEEN, JSON.stringify([...seen]))
}

function getSeenTitleLevel(): number {
  return parseInt(localStorage.getItem(LS_TITLE_SEEN_LEVEL) || '0', 10)
}

function saveSeenTitleLevel(level: number) {
  localStorage.setItem(LS_TITLE_SEEN_LEVEL, String(level))
}

// ---- Composable ----

export function useGamification(
  persons: Ref<Person[]>,
  relationships: Ref<Relationship[]>,
  personCompleteness: Ref<PersonCompleteness[]>,
  overallCompleteness: Ref<number>,
) {
  const { t } = useI18n()
  const totalPhotos = ref(0)
  const totalDocuments = ref(0)
  const interviewCopyCount = ref(
    parseInt(localStorage.getItem(LS_INTERVIEW_COPY_COUNT) || '0', 10)
  )
  const isInitialized = ref(false)

  async function initAsync() {
    try {
      totalPhotos.value = await db.photos.count()
      totalDocuments.value = await db.documents.count()
    } catch { /* silently fail */ }
    isInitialized.value = true
  }

  // ---- Kolena ----

  const kolena = computed(() =>
    calculateMaxGenerationDepth(persons.value, relationships.value)
  )

  // ---- Title ----

  const currentTitle = computed(() =>
    determineTitleTier(kolena.value, overallCompleteness.value)
  )

  const nextTitle = computed(() =>
    getNextTitleTier(currentTitle.value)
  )

  // Progress toward next title (0-100)
  const titleProgress = computed(() => {
    const next = nextTitle.value
    if (!next) return 100 // Max tier reached
    const current = currentTitle.value

    const prevKolena = current?.minKolena ?? 0
    const prevComp = current?.minCompleteness ?? 0

    // Average of kolena progress and completeness progress
    const kolenaRange = next.minKolena - prevKolena
    const kolenaProgress = kolenaRange > 0
      ? Math.min(100, ((kolena.value - prevKolena) / kolenaRange) * 100)
      : 100

    const compRange = next.minCompleteness - prevComp
    const compProgress = compRange > 0
      ? Math.min(100, ((overallCompleteness.value - prevComp) / compRange) * 100)
      : 100

    return Math.round(Math.min(kolenaProgress, compProgress))
  })

  // Hints for what user needs for next title
  const nextTitleHints = computed<string[]>(() => {
    const next = nextTitle.value
    if (!next) return []
    const hints: string[] = []
    if (kolena.value < next.minKolena) {
      const needed = next.minKolena - kolena.value
      const unit = needed === 1 ? t('gamification.generationSingular') : t('gamification.generationPlural')
      hints.push(t('gamification.hintAddGenerations', { count: needed, unit }))
    }
    if (overallCompleteness.value < next.minCompleteness) {
      hints.push(t('gamification.hintRaiseCompleteness', { percent: next.minCompleteness }))
    }
    return hints
  })

  // ---- Achievements ----

  const achievements = computed<AchievementState[]>(() => {
    const pc = personCompleteness.value
    const ps = persons.value
    const rels = relationships.value

    const countWithProfilePic = ps.filter(p => p.profilePictureTagId != null).length
    const countWithBio = ps.filter(p => p.bio && p.bio.length > 20).length
    const countWithBirthPlace = ps.filter(p => p.birthPlace).length
    const quizHighScore = parseInt(localStorage.getItem(LS_QUIZ_HIGHSCORE) || '0', 10)

    // Golden generation: any treeGeneration group with 2+ persons, all at 90%+
    const hasGoldenGen = (() => {
      const genGroups = new Map<number, PersonCompleteness[]>()
      for (const p of pc) {
        const gen = p.person.treeGeneration
        if (gen != null) {
          if (!genGroups.has(gen)) genGroups.set(gen, [])
          genGroups.get(gen)!.push(p)
        }
      }
      for (const group of genGroups.values()) {
        if (group.length >= 2 && group.every(g => g.score >= 90)) return true
      }
      return false
    })()

    return ACHIEVEMENTS.map((def): AchievementState => {
      switch (def.id) {
        case 'prvi-korak':
          return { def, unlocked: ps.length >= 1 }

        case 'porodicna-slika':
          return { def, unlocked: countWithProfilePic >= 10, progress: countWithProfilePic, progressMax: 10 }

        case 'pripovedac':
          return { def, unlocked: countWithBio >= 5, progress: countWithBio, progressMax: 5 }

        case 'kartograf':
          return { def, unlocked: countWithBirthPlace >= 10, progress: countWithBirthPlace, progressMax: 10 }

        case 'hronicar':
          return { def, unlocked: totalPhotos.value >= 20, progress: totalPhotos.value, progressMax: 20 }

        case 'arhivar':
          return { def, unlocked: totalDocuments.value >= 5, progress: totalDocuments.value, progressMax: 5 }

        case 'spona':
          return { def, unlocked: rels.length >= 20, progress: rels.length, progressMax: 20 }

        case 'intervjuista':
          return { def, unlocked: interviewCopyCount.value >= 3, progress: interviewCopyCount.value, progressMax: 3 }

        case 'kviz-majstor':
          return { def, unlocked: quizHighScore >= 8 }

        case 'stub-porodice':
          return { def, unlocked: pc.some(p => p.score >= 100) }

        case 'zlatna-generacija':
          return { def, unlocked: hasGoldenGen }

        default:
          return { def, unlocked: false }
      }
    })
  })

  const unlockedCount = computed(() =>
    achievements.value.filter(a => a.unlocked).length
  )

  // ---- Unlock Notifications ----

  function checkForNewUnlocks() {
    const toast = useToastStore()

    // Check title
    const title = currentTitle.value
    if (title) {
      const seenLevel = getSeenTitleLevel()
      if (title.level > seenLevel) {
        toast.success(t('gamification.toastNewTitle', { name: t(title.nameKey) }), 6000)
        saveSeenTitleLevel(title.level)
      }
    }

    // Check achievements
    const seen = getSeenAchievements()
    let changed = false
    for (const ach of achievements.value) {
      if (ach.unlocked && !seen.has(ach.def.id)) {
        toast.success(t('gamification.toastMedalUnlocked', { name: t(ach.def.nameKey) }), 5000)
        seen.add(ach.def.id)
        changed = true
      }
    }
    if (changed) saveSeenAchievements(seen)
  }

  // ---- Interview Copy Tracking ----

  function trackInterviewCopy() {
    interviewCopyCount.value++
    localStorage.setItem(LS_INTERVIEW_COPY_COUNT, String(interviewCopyCount.value))
  }

  return {
    initAsync,
    kolena,
    currentTitle,
    nextTitle,
    titleProgress,
    nextTitleHints,
    achievements,
    unlockedCount,
    checkForNewUnlocks,
    trackInterviewCopy,
  }
}
