import { ref } from 'vue'
import type { Person, Relationship } from '../types'
import { getDisplayName } from '../types'
import { useAuth } from './useAuth'

// ---- Types ----

export interface ScoredPerson {
  person: Person
  score: number
  signals: {
    nameQuality: number
    sameFamily: number
    firstDegree: number
    secondDegree: number
    crossFamily: number
    locationMatch: number
    relationshipDensity: number
    relativeNameMatch: number  // NEW: Score for matching relative names
  }
  matchedRelativeNames?: string[]  // NEW: Names of relatives that matched user's family
}

interface SearchIndex {
  adjacencyMap: Map<number, Set<number>>
  personFamilyMap: Map<number, number>
  personMap: Map<number, Person>  // NEW: Quick lookup of person by ID
  firstDegreeIds: Set<number>
  secondDegreeIds: Set<number>
  reachableFamilyIds: Set<number>
  userFamilyNames: Set<string>  // NEW: Normalized full names of user's family members
  userFamilyLocations: string[]  // NEW: Locations of user's family members
}

// ---- Scoring weights ----

const SCORE = {
  NAME_STARTS_WITH: 25,
  NAME_REVERSED_STARTS_WITH: 22,
  NAME_INCLUDES: 10,
  SAME_FAMILY: 20,
  FIRST_DEGREE: 20,
  SECOND_DEGREE: 12,
  CROSS_FAMILY: 10,
  LOCATION_EXACT: 15,  // Increased - location is important for disambiguation
  LOCATION_PARTIAL: 8,
  RELATIONSHIP_DENSITY_MAX: 5,
  // NEW: Relative name matching (most important for finding the right person!)
  RELATIVE_FULL_NAME_MATCH: 50,  // Candidate's relative has same full name as user's family member
  RELATIVE_LAST_NAME_MATCH: 10,   // Candidate's relative has same last name
} as const

// ---- Serbian character normalization ----

const serbianCharMap: Record<string, string> = {
  'ć': 'c', 'č': 'c',
  'š': 's',
  'ž': 'z',
  'đ': 'd',
  'Ć': 'C', 'Č': 'C',
  'Š': 'S',
  'Ž': 'Z',
  'Đ': 'D',
}

export function normalizeSerbian(str: string): string {
  // Pass 1: single-character replacements (đ→d, ć→c, š→s, ž→z, č→c)
  const charNormalized = str.split('').map(c => serbianCharMap[c] || c).join('')
  // Pass 2: ASCII digraph "dj" → "d" (common transliteration for đ)
  return charNormalized.replace(/dj/gi, 'd')
}

// ---- Global singleton state ----

const searchIndex = ref<SearchIndex | null>(null)
const isIndexReady = ref(false)

// ---- Index builders (module-level) ----

function buildAdjacencyMap(relationships: Relationship[]): Map<number, Set<number>> {
  const map = new Map<number, Set<number>>()
  for (const rel of relationships) {
    if (!map.has(rel.personId1)) map.set(rel.personId1, new Set())
    if (!map.has(rel.personId2)) map.set(rel.personId2, new Set())
    map.get(rel.personId1)!.add(rel.personId2)
    map.get(rel.personId2)!.add(rel.personId1)
  }
  return map
}

function buildPersonFamilyMap(persons: Person[]): Map<number, number> {
  const map = new Map<number, number>()
  for (const p of persons) {
    if (p.id != null && p.familyId != null) {
      map.set(p.id, p.familyId)
    }
  }
  return map
}

function buildUserProximityData(
  userPersonId: number | null,
  adjacencyMap: Map<number, Set<number>>,
  personFamilyMap: Map<number, number>,
): { firstDegreeIds: Set<number>; secondDegreeIds: Set<number>; reachableFamilyIds: Set<number> } {
  const firstDegreeIds = new Set<number>()
  const secondDegreeIds = new Set<number>()
  const reachableFamilyIds = new Set<number>()

  if (userPersonId == null) return { firstDegreeIds, secondDegreeIds, reachableFamilyIds }

  const neighbors = adjacencyMap.get(userPersonId)
  if (!neighbors) return { firstDegreeIds, secondDegreeIds, reachableFamilyIds }

  for (const neighborId of neighbors) {
    firstDegreeIds.add(neighborId)

    const famId = personFamilyMap.get(neighborId)
    if (famId != null) reachableFamilyIds.add(famId)

    const neighborsOfNeighbor = adjacencyMap.get(neighborId)
    if (neighborsOfNeighbor) {
      for (const secondId of neighborsOfNeighbor) {
        if (secondId !== userPersonId && !neighbors.has(secondId)) {
          secondDegreeIds.add(secondId)
        }
      }
    }
  }

  return { firstDegreeIds, secondDegreeIds, reachableFamilyIds }
}

function computeLocationScore(person: Person, userPerson: Person): number {
  const userLocations = [
    userPerson.birthPlace?.toLowerCase().trim(),
    userPerson.residenceLocation?.toLowerCase().trim(),
  ].filter(Boolean) as string[]

  if (userLocations.length === 0) return 0

  const personLocations = [
    person.birthPlace?.toLowerCase().trim(),
    person.residenceLocation?.toLowerCase().trim(),
  ].filter(Boolean) as string[]

  if (personLocations.length === 0) return 0

  // Exact match
  for (const ul of userLocations) {
    for (const pl of personLocations) {
      if (ul === pl) return SCORE.LOCATION_EXACT
    }
  }

  // Partial match — last comma-separated token (country/region)
  const lastToken = (loc: string) => {
    const parts = loc.split(',').map(s => s.trim())
    return parts[parts.length - 1]
  }

  const userTokens = userLocations.map(lastToken)
  const personTokens = personLocations.map(lastToken)

  for (const ut of userTokens) {
    for (const pt of personTokens) {
      if (ut === pt && ut.length > 1) return SCORE.LOCATION_PARTIAL
    }
  }

  return 0
}

// ---- Composable ----

export function useSmartSearch() {
  const { currentPerson, accessibleFamilyIds } = useAuth()

  function rebuildIndex(persons: Person[], relationships: Relationship[], userFamilyPersons?: Person[]): void {
    const adjacencyMap = buildAdjacencyMap(relationships)
    const personFamilyMap = buildPersonFamilyMap(persons)

    // Build person lookup map
    const personMap = new Map<number, Person>()
    for (const p of persons) {
      if (p.id != null) personMap.set(p.id, p)
    }

    const userPersonId = currentPerson.value?.id ?? null
    const { firstDegreeIds, secondDegreeIds, reachableFamilyIds } = buildUserProximityData(
      userPersonId,
      adjacencyMap,
      personFamilyMap,
    )

    // NEW: Build set of user's family member names (normalized full names)
    const userFamilyNames = new Set<string>()
    const userFamilyLocations: string[] = []
    const familyPersonsToUse = userFamilyPersons || persons.filter(p => {
      const userFamilyIds = accessibleFamilyIds.value
      return p.familyId && userFamilyIds.includes(p.familyId)
    })

    for (const p of familyPersonsToUse) {
      // Add normalized full name
      const fullName = normalizeSerbian(`${p.firstName || ''} ${p.lastName || ''}`.toLowerCase().trim())
      if (fullName.length > 3) {
        userFamilyNames.add(fullName)
      }
      // Also add reversed name (LastName FirstName)
      const reversedName = normalizeSerbian(`${p.lastName || ''} ${p.firstName || ''}`.toLowerCase().trim())
      if (reversedName.length > 3) {
        userFamilyNames.add(reversedName)
      }
      // Collect locations
      if (p.birthPlace) userFamilyLocations.push(p.birthPlace.toLowerCase())
      if (p.residenceLocation) userFamilyLocations.push(p.residenceLocation.toLowerCase())
    }

    searchIndex.value = {
      adjacencyMap,
      personFamilyMap,
      personMap,
      firstDegreeIds,
      secondDegreeIds,
      reachableFamilyIds,
      userFamilyNames,
      userFamilyLocations,
    }
    isIndexReady.value = true
  }

  function search(query: string, persons: Person[], maxResults: number = 8): ScoredPerson[] {
    if (!query.trim()) return []

    const normalizedQuery = normalizeSerbian(query.toLowerCase())
    const userFamilyIds = new Set(accessibleFamilyIds.value)
    const userPerson = currentPerson.value
    const index = searchIndex.value

    // Phase 1: Filter by name match
    const nameMatched = persons.filter(p => {
      const displayName = getDisplayName(p).toLowerCase()
      const normalizedName = normalizeSerbian(displayName)

      if (normalizedName.includes(normalizedQuery)) return true

      const parts = displayName.split(' ').filter(Boolean)
      if (parts.length >= 2) {
        const reversed = [...parts.slice(1), parts[0]].join(' ')
        if (normalizeSerbian(reversed).includes(normalizedQuery)) return true
      }

      return false
    })

    // Phase 2: Score each matched person
    const scored: ScoredPerson[] = nameMatched.map(person => {
      const signals = {
        nameQuality: 0,
        sameFamily: 0,
        firstDegree: 0,
        secondDegree: 0,
        crossFamily: 0,
        locationMatch: 0,
        relationshipDensity: 0,
        relativeNameMatch: 0,
      }
      const matchedRelativeNames: string[] = []

      // Name quality
      const displayName = getDisplayName(person).toLowerCase()
      const normalizedName = normalizeSerbian(displayName)
      const parts = displayName.split(' ').filter(Boolean)
      const reversed = parts.length >= 2
        ? normalizeSerbian([...parts.slice(1), parts[0]].join(' '))
        : ''

      if (normalizedName.startsWith(normalizedQuery)) {
        signals.nameQuality = SCORE.NAME_STARTS_WITH
      } else if (reversed && reversed.startsWith(normalizedQuery)) {
        signals.nameQuality = SCORE.NAME_REVERSED_STARTS_WITH
      } else {
        signals.nameQuality = SCORE.NAME_INCLUDES
      }

      // Context-aware signals (need index + user context)
      if (index && person.id != null) {
        // Same family
        if (person.familyId && userFamilyIds.has(person.familyId)) {
          signals.sameFamily = SCORE.SAME_FAMILY
        }

        // 1st-degree connection
        if (index.firstDegreeIds.has(person.id)) {
          signals.firstDegree = SCORE.FIRST_DEGREE
        }

        // 2nd-degree connection (only if not already 1st-degree)
        if (!signals.firstDegree && index.secondDegreeIds.has(person.id)) {
          signals.secondDegree = SCORE.SECOND_DEGREE
        }

        // Cross-family proximity
        if (
          person.familyId &&
          !userFamilyIds.has(person.familyId) &&
          index.reachableFamilyIds.has(person.familyId)
        ) {
          signals.crossFamily = SCORE.CROSS_FAMILY
        }

        // Location match - enhanced with user's family locations
        if (userPerson) {
          signals.locationMatch = computeLocationScore(person, userPerson)
        }
        // Also check against all family locations
        if (index.userFamilyLocations.length > 0) {
          const personLoc = (person.birthPlace || person.residenceLocation || '').toLowerCase()
          if (personLoc) {
            for (const famLoc of index.userFamilyLocations) {
              if (personLoc.includes(famLoc) || famLoc.includes(personLoc)) {
                signals.locationMatch = Math.max(signals.locationMatch, SCORE.LOCATION_EXACT)
                break
              }
              // Check last token (city/country)
              const personLastToken = personLoc.split(',').pop()?.trim() || ''
              const famLastToken = famLoc.split(',').pop()?.trim() || ''
              if (personLastToken && famLastToken && personLastToken === famLastToken) {
                signals.locationMatch = Math.max(signals.locationMatch, SCORE.LOCATION_PARTIAL)
              }
            }
          }
        }

        // Relationship density
        const connectionCount = index.adjacencyMap.get(person.id)?.size ?? 0
        signals.relationshipDensity = Math.min(connectionCount, SCORE.RELATIONSHIP_DENSITY_MAX)

        // NEW: Relative name matching - THE KEY FEATURE!
        // Check if this candidate's relatives have names matching user's family members
        if (index.userFamilyNames.size > 0) {
          const candidateRelativeIds = index.adjacencyMap.get(person.id)
          if (candidateRelativeIds) {
            const seenNames = new Set<string>()
            for (const relId of candidateRelativeIds) {
              const relative = index.personMap.get(relId)
              if (!relative) continue

              // Build normalized names for this relative
              const relFullName = normalizeSerbian(
                `${relative.firstName || ''} ${relative.lastName || ''}`.toLowerCase().trim()
              )
              const relReversedName = normalizeSerbian(
                `${relative.lastName || ''} ${relative.firstName || ''}`.toLowerCase().trim()
              )
              const relLastName = normalizeSerbian((relative.lastName || '').toLowerCase())

              // Check for full name match
              if (relFullName.length > 3 && index.userFamilyNames.has(relFullName) && !seenNames.has(relFullName)) {
                signals.relativeNameMatch += SCORE.RELATIVE_FULL_NAME_MATCH
                matchedRelativeNames.push(`${relative.firstName} ${relative.lastName}`)
                seenNames.add(relFullName)
              } else if (relReversedName.length > 3 && index.userFamilyNames.has(relReversedName) && !seenNames.has(relReversedName)) {
                signals.relativeNameMatch += SCORE.RELATIVE_FULL_NAME_MATCH
                matchedRelativeNames.push(`${relative.firstName} ${relative.lastName}`)
                seenNames.add(relReversedName)
              }
              // Check for last name match only (weaker signal)
              else if (relLastName.length > 2) {
                // Check if any user family name contains this last name
                for (const famName of index.userFamilyNames) {
                  if (famName.includes(relLastName) && !seenNames.has(relLastName)) {
                    signals.relativeNameMatch += SCORE.RELATIVE_LAST_NAME_MATCH
                    seenNames.add(relLastName)
                    break
                  }
                }
              }
            }
          }
        }
      }

      const score = Object.values(signals).reduce((sum, v) => sum + v, 0)
      return { person, score, signals, matchedRelativeNames: matchedRelativeNames.length > 0 ? matchedRelativeNames : undefined }
    })

    // Sort by score descending, ties broken alphabetically
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const nameA = normalizeSerbian(getDisplayName(a.person).toLowerCase())
      const nameB = normalizeSerbian(getDisplayName(b.person).toLowerCase())
      return nameA.localeCompare(nameB)
    })

    return scored.slice(0, maxResults)
  }

  return {
    rebuildIndex,
    search,
    isIndexReady,
    normalizeSerbian,
  }
}
