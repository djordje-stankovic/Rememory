import { ref, computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Person, Relationship, FaceEmbedding } from '../types'
import { getDisplayName } from '../types'
import type { PersonCompleteness } from './useDashboardStats'
import { db } from '../db'

// ---- Types ----

export interface InsightItem {
  label: string
  value: string
  type: 'stat' | 'fun'
}

export interface FacePair {
  person1: Person
  person2: Person
  similarity: number
}

export interface MigrationNode {
  location: string
  count: number
  generation: number // average generation of persons at this location
  personNames: string[]
}

export interface MigrationEdge {
  from: string
  to: string
}

export interface DailyPromptItem {
  text: string
  personId: number
  field: string
}

// ---- Helpers ----

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const mag = Math.sqrt(normA) * Math.sqrt(normB)
  return mag === 0 ? 0 : dot / mag
}

function parseDate(dateStr: string | undefined): Date | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? null : d
}

/** Simple seeded random based on date string */
function seededRandom(seed: string): () => number {
  let h = 0
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) - h + seed.charCodeAt(i)) | 0
  }
  return () => {
    h = (h * 1103515245 + 12345) & 0x7fffffff
    return h / 0x7fffffff
  }
}

// ---- Composable ----

export function useFamilyInsights(
  persons: Ref<Person[]>,
  relationships: Ref<Relationship[]>,
  personCompleteness: Ref<PersonCompleteness[]>,
) {
  const { t } = useI18n()
  const facePairs = ref<FacePair[]>([])
  const facePairsLoaded = ref(false)
  const insightSeed = ref(0) // for refresh

  // ---- Insights (fun facts) ----

  const allInsights = computed<InsightItem[]>(() => {
    void insightSeed.value
    const ps = persons.value
    const rels = relationships.value
    if (ps.length === 0) return []

    const items: InsightItem[] = []

    // Most common first name
    const nameCount = new Map<string, number>()
    for (const p of ps) {
      if (p.firstName) {
        const name = p.firstName.toLowerCase()
        nameCount.set(name, (nameCount.get(name) || 0) + 1)
      }
    }
    let topName = '', topNameCount = 0
    for (const [name, count] of nameCount) {
      if (count > topNameCount) { topName = name; topNameCount = count }
    }
    if (topNameCount >= 2) {
      items.push({
        label: t('insights.mostCommonName'),
        value: `${topName.charAt(0).toUpperCase() + topName.slice(1)} (${topNameCount}x)`,
        type: 'fun',
      })
    }

    // Oldest ancestor
    let oldest: Person | null = null, oldestDate: Date | null = null
    for (const p of ps) {
      const d = parseDate(p.birthDate)
      if (d && (!oldestDate || d < oldestDate)) {
        oldest = p; oldestDate = d
      }
    }
    if (oldest && oldestDate) {
      items.push({
        label: t('insights.oldestAncestor'),
        value: `${getDisplayName(oldest)} (${oldestDate.getFullYear()})`,
        type: 'stat',
      })
    }

    // Average children count (from parent relationships)
    const childCountMap = new Map<number, number>()
    for (const rel of rels) {
      if (rel.type === 'parent') {
        childCountMap.set(rel.personId1, (childCountMap.get(rel.personId1) || 0) + 1)
      } else if (rel.type === 'child') {
        childCountMap.set(rel.personId2, (childCountMap.get(rel.personId2) || 0) + 1)
      }
    }
    if (childCountMap.size > 0) {
      const totalChildren = [...childCountMap.values()].reduce((a, b) => a + b, 0)
      const avg = (totalChildren / childCountMap.size).toFixed(1)
      items.push({
        label: t('insights.avgChildren'),
        value: `${avg} ${t('insights.perParent')}`,
        type: 'stat',
      })
    }

    // Most common birthplace
    const placeCount = new Map<string, number>()
    for (const p of ps) {
      if (p.birthPlace) {
        const place = p.birthPlace.trim()
        placeCount.set(place, (placeCount.get(place) || 0) + 1)
      }
    }
    let topPlace = '', topPlaceCount = 0
    for (const [place, count] of placeCount) {
      if (count > topPlaceCount) { topPlace = place; topPlaceCount = count }
    }
    if (topPlaceCount >= 2) {
      items.push({
        label: t('insights.mostCommonBirthplace'),
        value: `${topPlace} (${topPlaceCount})`,
        type: 'fun',
      })
    }

    // Geographic spread
    const uniquePlaces = new Set(ps.map(p => p.birthPlace).filter(Boolean))
    if (uniquePlaces.size >= 2) {
      items.push({
        label: t('insights.geographicSpread'),
        value: `${uniquePlaces.size} ${t('insights.differentPlaces')}`,
        type: 'stat',
      })
    }

    // Gender ratio
    const males = ps.filter(p => p.gender === 'male').length
    const females = ps.filter(p => p.gender === 'female').length
    if (males > 0 && females > 0) {
      items.push({
        label: t('insights.genderRatio'),
        value: `${males} : ${females}`,
        type: 'stat',
      })
    }

    // Longest marriage (approximate from spouse pairs with birthDates)
    const spousePairs = rels.filter(r => r.type === 'spouse')
    let longestMarriage = 0, longestCouple = ''
    for (const rel of spousePairs) {
      const p1 = ps.find(p => p.id === rel.personId1)
      const p2 = ps.find(p => p.id === rel.personId2)
      if (!p1 || !p2) continue

      const birth1 = parseDate(p1.birthDate)
      const birth2 = parseDate(p2.birthDate)
      const death1 = parseDate(p1.deathDate)
      const death2 = parseDate(p2.deathDate)

      if (birth1 && birth2) {
        // Marriage starts roughly at max(births) + 20, ends at min(deaths) or now
        const marriageStart = Math.max(birth1.getFullYear(), birth2.getFullYear()) + 20
        const end1 = death1 ? death1.getFullYear() : new Date().getFullYear()
        const end2 = death2 ? death2.getFullYear() : new Date().getFullYear()
        const marriageEnd = Math.min(end1, end2)
        const years = marriageEnd - marriageStart

        if (years > longestMarriage && years > 0 && years < 80) {
          longestMarriage = years
          longestCouple = `${getDisplayName(p1)} ${t('insights.and')} ${getDisplayName(p2)}`
        }
      }
    }
    if (longestMarriage > 10) {
      items.push({
        label: t('insights.longestMarriage'),
        value: `~${longestMarriage} ${t('insights.yearsAbbrev')} — ${longestCouple}`,
        type: 'fun',
      })
    }

    // Total persons with bio
    const withBio = ps.filter(p => p.bio && p.bio.length > 20).length
    if (withBio > 0) {
      items.push({
        label: t('insights.writtenBiographies'),
        value: `${withBio} ${t('insights.of')} ${ps.length}`,
        type: 'stat',
      })
    }

    return items
  })

  // Show 4 random insights (deterministic shuffle using seed)
  const displayedInsights = computed(() => {
    const all = allInsights.value
    if (all.length <= 4) return all
    // Simple shuffle based on insightSeed
    const shuffled = [...all]
    const rand = seededRandom(String(insightSeed.value + Date.now()))
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    return shuffled.slice(0, 4)
  })

  function refreshInsights() {
    insightSeed.value++
  }

  // ---- Face Similarity ----

  async function loadFaceSimilarities() {
    if (facePairsLoaded.value) return
    try {
      const allEmbeddings = await db.faceEmbeddings.toArray()
      if (allEmbeddings.length < 2) { facePairsLoaded.value = true; return }

      // Group by personId, take first embedding per person
      const personEmbeddings = new Map<number, FaceEmbedding>()
      for (const emb of allEmbeddings) {
        if (!personEmbeddings.has(emb.personId) && emb.embedding.length === 512) {
          personEmbeddings.set(emb.personId, emb)
        }
      }

      const entries = [...personEmbeddings.entries()]
      if (entries.length < 2) { facePairsLoaded.value = true; return }

      // Compare all pairs
      const pairs: FacePair[] = []
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const [pid1, emb1] = entries[i]
          const [pid2, emb2] = entries[j]
          const sim = cosineSimilarity(emb1.embedding, emb2.embedding)
          const p1 = persons.value.find(p => p.id === pid1)
          const p2 = persons.value.find(p => p.id === pid2)
          if (p1 && p2 && sim > 0.3) { // Only show meaningful similarity
            pairs.push({ person1: p1, person2: p2, similarity: sim })
          }
        }
      }

      pairs.sort((a, b) => b.similarity - a.similarity)
      facePairs.value = pairs.slice(0, 5)
    } catch { /* silently fail */ }
    facePairsLoaded.value = true
  }

  // ---- Migration Flow ----

  const migrationFlow = computed<{ nodes: MigrationNode[]; edges: MigrationEdge[] }>(() => {
    const ps = persons.value
    // Group persons by birthPlace, compute average generation
    const locationMap = new Map<string, { count: number; genSum: number; genCount: number; names: string[] }>()

    for (const p of ps) {
      if (!p.birthPlace) continue
      const loc = p.birthPlace.trim()
      if (!locationMap.has(loc)) {
        locationMap.set(loc, { count: 0, genSum: 0, genCount: 0, names: [] })
      }
      const entry = locationMap.get(loc)!
      entry.count++
      if (entry.names.length < 3) entry.names.push(getDisplayName(p))
      if (p.treeGeneration != null) {
        entry.genSum += p.treeGeneration
        entry.genCount++
      } else if (p.birthDate) {
        // Approximate generation from birthDate (earlier = lower gen number)
        const year = new Date(p.birthDate).getFullYear()
        if (!isNaN(year)) {
          const approxGen = -Math.round((2000 - year) / 30) // ~30 years per generation
          entry.genSum += approxGen
          entry.genCount++
        }
      }
    }

    if (locationMap.size < 2) return { nodes: [], edges: [] }

    // Build nodes sorted by average generation
    const nodes: MigrationNode[] = []
    for (const [location, data] of locationMap) {
      const avgGen = data.genCount > 0 ? data.genSum / data.genCount : 0
      nodes.push({
        location,
        count: data.count,
        generation: Math.round(avgGen * 10) / 10,
        personNames: data.names,
      })
    }
    nodes.sort((a, b) => a.generation - b.generation)

    // Build edges between consecutive generation locations
    const edges: MigrationEdge[] = []
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({ from: nodes[i].location, to: nodes[i + 1].location })
    }

    return { nodes, edges }
  })

  // ---- Daily Prompt ----

  const dailyPrompt = computed<DailyPromptItem | null>(() => {
    const pc = personCompleteness.value
    if (pc.length === 0) return null

    // Get incomplete persons
    const incomplete = pc.filter(p => p.score < 100 && p.missing.length > 0)
    if (incomplete.length === 0) return null

    // Seeded random based on today's date
    const today = new Date().toISOString().slice(0, 10)
    const rand = seededRandom(today)
    const idx = Math.floor(rand() * incomplete.length)
    const chosen = incomplete[idx]

    const name = getDisplayName(chosen.person)
    const field = chosen.missing[0]

    // Map field to friendly text using i18n
    const promptMap: Record<string, string> = {
      'ime i prezime': t('insights.promptCheckName', { name }),
      'pol': t('insights.promptAddGender', { name }),
      'datum rođenja': t('insights.promptAddBirthDate', { name }),
      'mesto rođenja': t('insights.promptAddBirthPlace', { name }),
      'biografija': t('insights.promptWriteBio', { name }),
      'profilna slika': t('insights.promptAddPhoto', { name }),
      'veze sa drugim osobama': t('insights.promptLinkPerson', { name }),
      'fotografija': t('insights.promptAddPicture', { name }),
    }

    return {
      text: promptMap[field] || t('insights.promptDefault', { name }),
      personId: chosen.person.id!,
      field,
    }
  })

  return {
    // Insights
    allInsights,
    displayedInsights,
    refreshInsights,
    // Face similarity
    facePairs,
    facePairsLoaded,
    loadFaceSimilarities,
    // Migration
    migrationFlow,
    // Daily prompt
    dailyPrompt,
  }
}
