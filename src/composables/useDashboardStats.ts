import { ref, computed, type Ref } from 'vue'
import type { Person, Relationship, Family } from '../types'
import { getDisplayName, formatFamilyName, formatName } from '../types'
import { tagRepository } from '../db/repositories/TagRepository'

// ---- Types ----

export interface PersonCompleteness {
  person: Person
  score: number
  missing: string[]
  medal: 'gold' | 'silver' | 'bronze' | null
}

export interface TodayEvent {
  person: Person
  type: 'birthday' | 'memorial'
  date: string
  yearsAgo: number
}

export interface InterviewQuestion {
  question: string
  personId: number
  fieldName: string
  priority: number
}

export interface QuizQuestion {
  question: string
  options: string[]
  correctIndex: number
  personId: number
  type: string
}

export interface TimelineEvent {
  date: Date
  person: Person
  type: 'birth' | 'death'
  label: string
  year: number
}

// ---- Helpers ----

function parseDate(dateStr: string | undefined): Date | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? null : d
}

function getGenderLabel(person: Person, male: string, female: string): string {
  return person.gender === 'female' ? female : male
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---- Composable ----

export function useDashboardStats(
  persons: Ref<Person[]>,
  relationships: Ref<Relationship[]>,
  families: Ref<Family[]>,
) {
  // Async data
  const personTagCounts = ref<Map<number, number>>(new Map())
  const isInitialized = ref(false)

  // Load tag counts per person (async) — re-runs each time to pick up new persons
  async function initAsync() {
    const tagMap = new Map<number, number>()
    try {
      for (const p of persons.value) {
        if (p.id != null) {
          const tags = await tagRepository.getByPersonId(p.id)
          if (tags.length > 0) tagMap.set(p.id, tags.length)
        }
      }
    } catch {
      // Silently fail — tags are optional enhancement
    }
    personTagCounts.value = tagMap
    isInitialized.value = true
  }

  // ---- Relationship index ----

  const relationshipIndex = computed(() => {
    const map = new Map<number, number>()
    for (const rel of relationships.value) {
      map.set(rel.personId1, (map.get(rel.personId1) || 0) + 1)
      map.set(rel.personId2, (map.get(rel.personId2) || 0) + 1)
    }
    return map
  })

  // ---- Person completeness ----

  const personCompleteness = computed<PersonCompleteness[]>(() => {
    return persons.value.map(p => {
      let score = 0
      const missing: string[] = []

      // Name (10)
      if (p.firstName && p.lastName) {
        score += 10
      } else {
        missing.push('ime i prezime')
      }

      // Gender (10)
      if (p.gender) {
        score += 10
      } else {
        missing.push('pol')
      }

      // Birth date (15)
      if (p.birthDate) {
        score += 15
      } else {
        missing.push('datum rođenja')
      }

      // Birth place (10)
      if (p.birthPlace) {
        score += 10
      } else {
        missing.push('mesto rođenja')
      }

      // Bio (20)
      if (p.bio && p.bio.length > 20) {
        score += 20
      } else {
        missing.push('biografija')
      }

      // Profile picture (15)
      if (p.profilePictureTagId != null) {
        score += 15
      } else {
        missing.push('profilna slika')
      }

      // At least 1 relationship (10)
      if (p.id != null && (relationshipIndex.value.get(p.id) || 0) > 0) {
        score += 10
      } else {
        missing.push('veze sa drugim osobama')
      }

      // At least 1 photo tag (10)
      if (p.id != null && (personTagCounts.value.get(p.id) || 0) > 0) {
        score += 10
      } else {
        missing.push('fotografija')
      }

      let medal: PersonCompleteness['medal'] = null
      if (score >= 90) medal = 'gold'
      else if (score >= 75) medal = 'silver'
      else if (score >= 50) medal = 'bronze'

      return { person: p, score, missing, medal }
    })
  })

  const overallCompleteness = computed(() => {
    const items = personCompleteness.value
    if (items.length === 0) return 0
    const total = items.reduce((sum, pc) => sum + pc.score, 0)
    return Math.round(total / items.length)
  })

  const topIncomplete = computed(() => {
    return [...personCompleteness.value]
      .filter(pc => pc.score < 100)
      .sort((a, b) => a.score - b.score)
      .slice(0, 4)
  })

  // ---- Today in history ----

  function getDateEvents(rangeType: 'today' | 'week'): TodayEvent[] {
    const now = new Date()
    const todayMonth = now.getMonth()
    const todayDay = now.getDate()
    const events: TodayEvent[] = []

    for (const p of persons.value) {
      // Birthday
      const birth = parseDate(p.birthDate)
      if (birth) {
        const isMatch = rangeType === 'today'
          ? birth.getMonth() === todayMonth && birth.getDate() === todayDay
          : isWithinWeek(birth, now)

        if (isMatch) {
          events.push({
            person: p,
            type: 'birthday',
            date: p.birthDate!,
            yearsAgo: now.getFullYear() - birth.getFullYear(),
          })
        }
      }

      // Memorial
      const death = parseDate(p.deathDate)
      if (death) {
        const isMatch = rangeType === 'today'
          ? death.getMonth() === todayMonth && death.getDate() === todayDay
          : isWithinWeek(death, now)

        if (isMatch) {
          events.push({
            person: p,
            type: 'memorial',
            date: p.deathDate!,
            yearsAgo: now.getFullYear() - death.getFullYear(),
          })
        }
      }
    }

    return events.sort((a, b) => {
      // Today events first, then by type (birthday before memorial)
      if (a.type !== b.type) return a.type === 'birthday' ? -1 : 1
      return a.yearsAgo - b.yearsAgo
    })
  }

  function isWithinWeek(date: Date, now: Date): boolean {
    const m = date.getMonth()
    const d = date.getDate()
    // Check if within +-3 days of today (same month approximation)
    if (m !== now.getMonth()) return false
    const diff = Math.abs(d - now.getDate())
    return diff > 0 && diff <= 3
  }

  const todayEvents = computed(() => getDateEvents('today'))
  const thisWeekEvents = computed(() => getDateEvents('week'))

  // ---- Interview questions ----

  const interviewSeed = ref(0) // for shuffle

  const interviewQuestions = computed<InterviewQuestion[]>(() => {
    // Access seed to make this reactive to refresh
    void interviewSeed.value

    const questions: InterviewQuestion[] = []

    for (const p of persons.value) {
      if (p.id == null) continue
      const name = getDisplayName(p)

      // Priority order: birthDate(5) > birthPlace(4) > bio(3) > photos(2) > relationships(1)
      if (!p.birthDate) {
        questions.push({
          question: `Kada je ${getGenderLabel(p, 'rođen', 'rođena')} ${name}?`,
          personId: p.id,
          fieldName: 'birthDate',
          priority: 5,
        })
      }

      if (!p.birthPlace) {
        questions.push({
          question: `Gde je ${getGenderLabel(p, 'rođen', 'rođena')} ${name}?`,
          personId: p.id,
          fieldName: 'birthPlace',
          priority: 4,
        })
      }

      if (!p.bio || p.bio.length <= 20) {
        questions.push({
          question: `Možete li nam ispričati nešto o životu ${formatName(p.firstName)}${p.gender === 'female' ? 'e' : 'a'} ${formatName(p.lastName)}?`,
          personId: p.id,
          fieldName: 'bio',
          priority: 3,
        })
      }

      if (p.id != null && (personTagCounts.value.get(p.id) || 0) === 0) {
        questions.push({
          question: `Da li imate neku fotografiju na kojoj je ${name}?`,
          personId: p.id,
          fieldName: 'photo',
          priority: 2,
        })
      }

      if (p.id != null && (relationshipIndex.value.get(p.id) || 0) === 0) {
        questions.push({
          question: `Ko su bili roditelji ili deca od ${formatName(p.firstName)}${p.gender === 'female' ? 'e' : 'a'} ${formatName(p.lastName)}?`,
          personId: p.id,
          fieldName: 'relationships',
          priority: 1,
        })
      }
    }

    // Sort by priority desc, then shuffle within same priority groups
    questions.sort((a, b) => b.priority - a.priority)

    return questions.slice(0, 8)
  })

  function refreshInterviewQuestions() {
    interviewSeed.value++
  }

  // ---- Quiz ----

  function generateQuiz(count: number = 8): QuizQuestion[] {
    const questions: QuizQuestion[] = []
    const usedPersonIds = new Set<number>()

    const personsWithData = persons.value.filter(p => p.id != null)
    if (personsWithData.length < 2) return []

    // All known birthPlaces for wrong answers
    const allBirthPlaces = [...new Set(
      personsWithData.map(p => p.birthPlace).filter(Boolean) as string[]
    )]

    // All family names
    const allFamilyNames = [...new Set(
      families.value.map(f => formatFamilyName(f.name)).filter(Boolean)
    )]

    // Type 1: Where was X born?
    const withBirthPlace = shuffle(personsWithData.filter(p => p.birthPlace && !usedPersonIds.has(p.id!)))
    for (const p of withBirthPlace) {
      if (questions.length >= count) break
      if (allBirthPlaces.length < 2) break

      const correct = p.birthPlace!
      const wrongOptions = shuffle(allBirthPlaces.filter(bp => bp !== correct)).slice(0, 3)
      if (wrongOptions.length < 3) {
        // Pad with made-up options
        const fallbacks = ['Beograd', 'Novi Sad', 'Niš', 'Kragujevac', 'Subotica', 'Leskovac']
        while (wrongOptions.length < 3) {
          const fb = fallbacks.find(f => f !== correct && !wrongOptions.includes(f))
          if (fb) wrongOptions.push(fb)
          else break
        }
      }
      if (wrongOptions.length < 3) continue

      const options = shuffle([correct, ...wrongOptions])
      questions.push({
        question: `Gde je ${getGenderLabel(p, 'rođen', 'rođena')} ${getDisplayName(p)}?`,
        options,
        correctIndex: options.indexOf(correct),
        personId: p.id!,
        type: 'birthPlace',
      })
      usedPersonIds.add(p.id!)
    }

    // Type 2: Who is older?
    const withBirthDate = shuffle(personsWithData.filter(p => p.birthDate && !usedPersonIds.has(p.id!)))
    for (let i = 0; i < withBirthDate.length - 1 && questions.length < count; i += 2) {
      const p1 = withBirthDate[i]
      const p2 = withBirthDate[i + 1]
      const d1 = parseDate(p1.birthDate)
      const d2 = parseDate(p2.birthDate)
      if (!d1 || !d2) continue

      const older = d1 < d2 ? p1 : p2
      const name1 = getDisplayName(p1)
      const name2 = getDisplayName(p2)
      const options = [name1, name2, 'Isti su godište', 'Ne znam']
      const correctIdx = options.indexOf(getDisplayName(older))

      questions.push({
        question: `Ko je stariji?`,
        options,
        correctIndex: correctIdx,
        personId: older.id!,
        type: 'age',
      })
      usedPersonIds.add(p1.id!)
      usedPersonIds.add(p2.id!)
    }

    // Type 3: How many children does X have?
    const parentRels = relationships.value.filter(r => r.type === 'parent')
    const childCounts = new Map<number, number>()
    for (const rel of parentRels) {
      childCounts.set(rel.personId1, (childCounts.get(rel.personId1) || 0) + 1)
    }

    const parents = shuffle(
      personsWithData.filter(p => childCounts.has(p.id!) && !usedPersonIds.has(p.id!))
    )
    for (const p of parents) {
      if (questions.length >= count) break
      const correct = childCounts.get(p.id!)!
      const wrongNums = shuffle([1, 2, 3, 4, 5, 6].filter(n => n !== correct)).slice(0, 3)
      const options = shuffle([String(correct), ...wrongNums.map(String)])

      questions.push({
        question: `Koliko dece je ${getGenderLabel(p, 'imao', 'imala')} ${getDisplayName(p)}?`,
        options,
        correctIndex: options.indexOf(String(correct)),
        personId: p.id!,
        type: 'children',
      })
      usedPersonIds.add(p.id!)
    }

    // Type 4: Which family does X belong to?
    if (allFamilyNames.length >= 2) {
      const withFamily = shuffle(
        personsWithData.filter(p => p.familyId && !usedPersonIds.has(p.id!))
      )
      for (const p of withFamily) {
        if (questions.length >= count) break
        const family = families.value.find(f => f.id === p.familyId)
        if (!family) continue

        const correct = formatFamilyName(family.name)
        const wrongFamilies = shuffle(allFamilyNames.filter(fn => fn !== correct)).slice(0, 3)
        if (wrongFamilies.length < 3) continue

        const options = shuffle([correct, ...wrongFamilies])
        questions.push({
          question: `Kom prezimenu pripada ${formatName(p.firstName)}?`,
          options,
          correctIndex: options.indexOf(correct),
          personId: p.id!,
          type: 'family',
        })
        usedPersonIds.add(p.id!)
      }
    }

    return shuffle(questions).slice(0, count)
  }

  // ---- Timeline ----

  const timelineEvents = computed<TimelineEvent[]>(() => {
    const events: TimelineEvent[] = []

    for (const p of persons.value) {
      const birth = parseDate(p.birthDate)
      if (birth) {
        events.push({
          date: birth,
          person: p,
          type: 'birth',
          label: `${getGenderLabel(p, 'Rođen', 'Rođena')} ${birth.getFullYear()}`,
          year: birth.getFullYear(),
        })
      }

      const death = parseDate(p.deathDate)
      if (death) {
        events.push({
          date: death,
          person: p,
          type: 'death',
          label: `${getGenderLabel(p, 'Preminuo', 'Preminula')} ${death.getFullYear()}`,
          year: death.getFullYear(),
        })
      }
    }

    events.sort((a, b) => a.date.getTime() - b.date.getTime())
    return events.slice(0, 30)
  })

  // ---- Basic stats ----

  const totalPersons = computed(() => persons.value.length)
  const totalFamilies = computed(() => families.value.length)

  const totalWithBio = computed(() =>
    persons.value.filter(p => p.bio && p.bio.length > 20).length
  )

  const totalWithPhotos = computed(() => {
    let count = 0
    for (const p of persons.value) {
      if (p.id != null && (personTagCounts.value.get(p.id) || 0) > 0) count++
    }
    return count
  })

  return {
    // Init
    initAsync,
    isInitialized,
    // Completeness
    overallCompleteness,
    personCompleteness,
    topIncomplete,
    // Today in history
    todayEvents,
    thisWeekEvents,
    // Interview
    interviewQuestions,
    refreshInterviewQuestions,
    // Quiz
    generateQuiz,
    // Timeline
    timelineEvents,
    // Stats
    totalPersons,
    totalFamilies,
    totalWithPhotos,
    totalWithBio,
  }
}
