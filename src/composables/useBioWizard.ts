import { ref, computed, type Ref } from 'vue'

// ---- Types ----

export type QuestionType = 'text' | 'yesno' | 'select' | 'number'
export type WizardPhase = 'intro' | 'quiz' | 'generating' | 'preview'

export interface BioQuestion {
  id: string
  topicId: string
  text: string
  type: QuestionType
  options?: string[]
  placeholder?: string
  parentId?: string
  showWhen?: (answers: Map<string, BioAnswer>) => boolean
}

export interface BioAnswer {
  questionId: string
  value: string | number | boolean | null
  skipped: boolean
}

export interface BioTopic {
  id: string
  label: string
  icon: string
  questions: BioQuestion[]
  showWhen?: (ctx: PersonContext) => boolean
}

export interface PersonContext {
  firstName: string
  lastName: string
  gender: 'male' | 'female' | ''
  birthDate?: string
  deathDate?: string
  birthPlace?: string
  existingBio?: string
}

// ---- Gender helper ----

function g(ctx: PersonContext, male: string, female: string): string {
  return ctx.gender === 'female' ? female : male
}

// ---- Gender-aware text resolution for question text ----

function resolveText(template: string, ctx: PersonContext): string {
  const f = ctx.gender === 'female'
  return template
    .replace(/\{name\}/g, ctx.firstName || 'ova osoba')
    .replace(/\{rodjen\}/g, f ? 'rođena' : 'rođen')
    .replace(/\{odrastao\}/g, f ? 'odrasla' : 'odrastao')
    .replace(/\{radio\}/g, f ? 'radila' : 'radio')
    .replace(/\{voleo\}/g, f ? 'volela' : 'voleo')
    .replace(/\{bio\}/g, f ? 'bila' : 'bio')
    .replace(/\{imao\}/g, f ? 'imala' : 'imao')
    .replace(/\{bavio\}/g, f ? 'bavila' : 'bavio')
    .replace(/\{njegov\}/g, f ? 'njen' : 'njegov')
    .replace(/\{ga\}/g, f ? 'je' : 'ga')
    .replace(/\{mu\}/g, f ? 'joj' : 'mu')
    .replace(/\{ostavio\}/g, f ? 'ostavila' : 'ostavio')
    .replace(/\{plašio\}/g, f ? 'plašila' : 'plašio')
    .replace(/\{završio\}/g, f ? 'završila' : 'završio')
    .replace(/\{studirao\}/g, f ? 'studirala' : 'studirao')
    .replace(/\{menjao\}/g, f ? 'menjala' : 'menjao')
    .replace(/\{provodio\}/g, f ? 'provodila' : 'provodio')
}

// ---- Helpers ----

function wasAnswered(answers: Map<string, BioAnswer>, id: string): boolean {
  const a = answers.get(id)
  return !!a && !a.skipped && a.value != null && a.value !== ''
}

function getVal(answers: Map<string, BioAnswer>, id: string): string | number | boolean | null {
  const a = answers.get(id)
  if (!a || a.skipped) return null
  return a.value
}

function getAnswerValue(answers: Map<string, BioAnswer>, id: string): string | number | boolean | null {
  return getVal(answers, id)
}

function str(val: string | number | boolean | null): string {
  if (val == null || val === '' || val === false) return ''
  if (val === true) return 'da'
  return String(val).trim()
}

// Strip leading prepositions so templates don't produce "u U Beloj Palanci"
function stripLeadingPrep(s: string): string {
  return s.replace(/^(u |iz |sa |na |od |do |po |za |kod |kroz |ka |prema )/i, '').trim()
}

// Capitalize first letter (handles Serbian đ, ć, č, š, ž)
function capitalize(s: string): string {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ---- Question tree ----

function buildTopics(): BioTopic[] {
  return [
    // TOPIC: birth
    {
      id: 'birth',
      label: 'Rođenje i poreklo',
      icon: '👶',
      questions: [
        {
          id: 'birth_1', topicId: 'birth', type: 'text',
          text: 'Gde je {name} {rodjen}?',
          placeholder: 'npr. Beograd, Niš, selo Gornje Polje...',
        },
        {
          id: 'birth_2', topicId: 'birth', type: 'text',
          text: 'Znate li nešto zanimljivo o {njegov} rođenju ili poreklu porodice?',
          placeholder: 'Bilo šta zanimljivo — priča, poreklo, tradicija...',
        },
      ],
    },

    // TOPIC: childhood
    {
      id: 'childhood',
      label: 'Detinjstvo',
      icon: '🧸',
      questions: [
        {
          id: 'child_1', topicId: 'childhood', type: 'text',
          text: 'Gde je {name} {odrastao} i kakvo je bilo detinjstvo?',
          placeholder: 'Mesto, atmosfera, drugari, igre...',
        },
        {
          id: 'child_2', topicId: 'childhood', type: 'text',
          text: 'Šta je {voleo} da radi kao dete?',
          placeholder: 'Igre, aktivnosti, nestašluci...',
        },
        {
          id: 'child_3', topicId: 'childhood', type: 'text',
          text: 'Ima li neka priča ili sećanje iz detinjstva?',
          placeholder: 'Najbolji drug, smešna priča, poseban trenutak...',
        },
      ],
    },

    // TOPIC: education - SIMPLIFIED: one freeform + optional follow-ups
    {
      id: 'education',
      label: 'Školovanje',
      icon: '🎓',
      questions: [
        {
          id: 'edu_1', topicId: 'education', type: 'text',
          text: 'Opišite školovanje — škola, fakultet, sve što znate.',
          placeholder: 'npr. Završio Gimnaziju u Nišu, studirao na PMF-u...',
        },
        {
          id: 'edu_2', topicId: 'education', type: 'select',
          text: 'Kakav je {bio} đak?',
          options: ['Odličan', 'Vrlo dobar', 'Dobar', 'Nije voleo školu'],
        },
        {
          id: 'edu_3', topicId: 'education', type: 'text',
          text: 'Ima li neka priča iz školskih dana?',
          placeholder: 'Zanimljiv događaj, sećanje...',
        },
      ],
    },

    // TOPIC: career - SIMPLIFIED
    {
      id: 'career',
      label: 'Karijera',
      icon: '💼',
      questions: [
        {
          id: 'career_1', topicId: 'career', type: 'text',
          text: 'Čime se {name} {bavio} u životu? Opišite karijeru.',
          placeholder: 'Zanimanja, koliko dugo, razni poslovi...',
        },
        {
          id: 'career_2', topicId: 'career', type: 'text',
          text: 'Šta je {voleo} kod svog posla ili čime se ponosio?',
          placeholder: 'Uspeh, priznanje, omiljeni deo posla...',
        },
      ],
    },

    // TOPIC: love
    {
      id: 'love',
      label: 'Ljubav i brak',
      icon: '❤️',
      questions: [
        {
          id: 'love_1', topicId: 'love', type: 'yesno',
          text: 'Da li je {name} {bio} u braku?',
        },
        {
          id: 'love_1a', topicId: 'love', type: 'text',
          text: 'Ispričajte o vezi — kako su se upoznali, kakav je bio brak...',
          placeholder: 'Priča o upoznavanju, venčanju, zajedničkom životu...',
          parentId: 'love_1',
          showWhen: (a) => getVal(a, 'love_1') === true,
        },
        {
          id: 'love_1b', topicId: 'love', type: 'text',
          text: 'Da li je {imao} neku ljubavnu priču vrednu pamćenja?',
          placeholder: 'Romantična priča, zanimljiv susret...',
          parentId: 'love_1',
          showWhen: (a) => getVal(a, 'love_1') === false,
        },
      ],
    },

    // TOPIC: family
    {
      id: 'family',
      label: 'Porodica',
      icon: '👪',
      questions: [
        {
          id: 'fam_1', topicId: 'family', type: 'number',
          text: 'Koliko dece je {name} {imao}?',
          placeholder: 'Broj dece',
        },
        {
          id: 'fam_1a', topicId: 'family', type: 'text',
          text: 'Kakav je {bio} roditelj? Šta je {voleo} kod svoje dece?',
          placeholder: 'Strog, nežan, zaštitnik, šaljivdžija...',
          parentId: 'fam_1',
          showWhen: (a) => {
            const v = getVal(a, 'fam_1')
            return typeof v === 'number' && v > 0
          },
        },
        {
          id: 'fam_2', topicId: 'family', type: 'text',
          text: 'Kakav je bio odnos sa roditeljima i širom porodicom?',
          placeholder: 'Blizak sa bratom, poštovao roditelje, okupljao porodicu...',
        },
      ],
    },

    // TOPIC: personality
    {
      id: 'personality',
      label: 'Ličnost i karakter',
      icon: '✨',
      questions: [
        {
          id: 'pers_1', topicId: 'personality', type: 'text',
          text: 'Kako biste opisali {name} kao osobu?',
          placeholder: 'Karakter, osobine, temperament...',
        },
        {
          id: 'pers_2', topicId: 'personality', type: 'yesno',
          text: 'Da li je {bio} duhovit?',
        },
        {
          id: 'pers_2a', topicId: 'personality', type: 'text',
          text: 'Sećate li se neke {njegov} fore, izreke ili navike?',
          placeholder: 'Omiljena izreka, fora, smešna navika...',
          parentId: 'pers_2',
          showWhen: (a) => getVal(a, 'pers_2') === true,
        },
      ],
    },

    // TOPIC: hobbies
    {
      id: 'hobbies',
      label: 'Hobiji i interesovanja',
      icon: '🎨',
      questions: [
        {
          id: 'hob_1', topicId: 'hobbies', type: 'text',
          text: 'Šta je {name} {voleo} da radi u slobodno vreme?',
          placeholder: 'Hobiji, sport, putovanja, kuvanje, muzika...',
        },
        {
          id: 'hob_2', topicId: 'hobbies', type: 'text',
          text: 'Da li je {imao} neki poseban talenat ili strast?',
          placeholder: 'Talenat, kolekcija, posebna veština...',
        },
      ],
    },

    // TOPIC: stories
    {
      id: 'stories',
      label: 'Životne priče',
      icon: '📖',
      questions: [
        {
          id: 'story_1', topicId: 'stories', type: 'text',
          text: 'Koja je najsmešnija ili najupečatljivija priča o {name}?',
          placeholder: 'Priča koja se uvek prepričava...',
        },
        {
          id: 'story_2', topicId: 'stories', type: 'text',
          text: 'Da li je {imao} neki životni moto ili mudrost?',
          placeholder: 'Izreka, životna filozofija, savet...',
        },
        {
          id: 'story_3', topicId: 'stories', type: 'text',
          text: 'Šta biste voleli da buduće generacije znaju o {name}?',
          placeholder: 'Nešto što ne sme da se zaboravi...',
        },
      ],
    },

    // TOPIC: legacy (only if person has deathDate)
    {
      id: 'legacy',
      label: 'Nasleđe',
      icon: '🕯️',
      showWhen: (ctx) => !!ctx.deathDate,
      questions: [
        {
          id: 'leg_1', topicId: 'legacy', type: 'text',
          text: 'Kako je {name} {provodio} poslednje godine?',
          placeholder: 'Mirno, aktivno, okružen porodicom...',
        },
        {
          id: 'leg_2', topicId: 'legacy', type: 'text',
          text: 'Šta vam najviše nedostaje i šta je {ostavio} kao nasleđe?',
          placeholder: 'Sećanja, vrednosti, tradicije...',
        },
      ],
    },
  ]
}

// ---- Biography generation ----

function generateBirthParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []
  const name = capitalize(ctx.firstName)

  const birthPlace = str(getAnswerValue(answers, 'birth_1'))
  const birthExtra = str(getAnswerValue(answers, 'birth_2'))

  if (birthPlace) {
    const place = stripLeadingPrep(birthPlace)
    parts.push(`${name} je ${g(ctx, 'rođen', 'rođena')} u ${place}.`)
  }

  if (birthExtra) {
    parts.push(capitalize(birthExtra) + (birthExtra.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateChildhoodParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const childhood = str(getAnswerValue(answers, 'child_1'))
  const activities = str(getAnswerValue(answers, 'child_2'))
  const memories = str(getAnswerValue(answers, 'child_3'))

  if (childhood) {
    // User might type "u Beloj Palanci" or "Bela Palanka" - handle both
    const clean = stripLeadingPrep(childhood)
    // If it's just a place name, wrap in sentence. If it's a full sentence, use as-is.
    if (clean.length < 40 && !clean.includes(',') && !clean.includes('.')) {
      parts.push(`${g(ctx, 'Odrastao', 'Odrasla')} je u ${clean}.`)
    } else {
      parts.push(capitalize(clean) + (clean.endsWith('.') ? '' : '.'))
    }
  }

  if (activities) {
    const clean = stripLeadingPrep(activities)
    parts.push(`Kao dete, ${g(ctx, 'voleo', 'volela')} je ${clean.toLowerCase()}` + (clean.endsWith('.') ? '' : '.'))
  }

  if (memories) {
    parts.push(capitalize(memories) + (memories.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateEducationParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const education = str(getAnswerValue(answers, 'edu_1'))
  const grades = str(getAnswerValue(answers, 'edu_2'))
  const schoolStory = str(getAnswerValue(answers, 'edu_3'))

  if (education) {
    parts.push(capitalize(education) + (education.endsWith('.') ? '' : '.'))
  }

  if (grades) {
    const gradeMap: Record<string, string> = {
      'Odličan': `${g(ctx, 'Bio', 'Bila')} je odličan đak.`,
      'Vrlo dobar': `${g(ctx, 'Bio', 'Bila')} je vrlo dobar đak.`,
      'Dobar': `${g(ctx, 'Bio', 'Bila')} je dobar đak.`,
      'Nije voleo školu': `Škola ${g(ctx, 'mu', 'joj')} nije bila omiljena.`,
    }
    if (gradeMap[grades]) parts.push(gradeMap[grades])
  }

  if (schoolStory) {
    parts.push(capitalize(schoolStory) + (schoolStory.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateCareerParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const career = str(getAnswerValue(answers, 'career_1'))
  const pride = str(getAnswerValue(answers, 'career_2'))

  if (career) {
    parts.push(capitalize(career) + (career.endsWith('.') ? '' : '.'))
  }

  if (pride) {
    parts.push(capitalize(pride) + (pride.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateLoveParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const married = getAnswerValue(answers, 'love_1')
  const marriageStory = str(getAnswerValue(answers, 'love_1a'))
  const loveStory = str(getAnswerValue(answers, 'love_1b'))

  if (married === true) {
    if (marriageStory) {
      parts.push(capitalize(marriageStory) + (marriageStory.endsWith('.') ? '' : '.'))
    } else {
      parts.push(`${g(ctx, 'Bio', 'Bila')} je u braku.`)
    }
  } else if (married === false && loveStory) {
    parts.push(capitalize(loveStory) + (loveStory.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateFamilyParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const numChildren = getAnswerValue(answers, 'fam_1')
  const parenthood = str(getAnswerValue(answers, 'fam_1a'))
  const familyRelations = str(getAnswerValue(answers, 'fam_2'))

  if (typeof numChildren === 'number' && numChildren > 0) {
    const childWord = numChildren === 1 ? 'dete' : 'dece'
    parts.push(`${g(ctx, 'Imao', 'Imala')} je ${numChildren} ${childWord}.`)
  } else if (typeof numChildren === 'number' && numChildren === 0) {
    parts.push(`Nije ${g(ctx, 'imao', 'imala')} dece.`)
  }

  if (parenthood) {
    parts.push(capitalize(parenthood) + (parenthood.endsWith('.') ? '' : '.'))
  }

  if (familyRelations) {
    parts.push(capitalize(familyRelations) + (familyRelations.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generatePersonalityParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []
  const name = capitalize(ctx.firstName)

  const description = str(getAnswerValue(answers, 'pers_1'))
  const funny = getAnswerValue(answers, 'pers_2')
  const jokes = str(getAnswerValue(answers, 'pers_2a'))

  if (description) {
    // If user typed short words (traits), wrap in sentence. If long text, use as-is.
    if (description.length < 50 && !description.includes('.')) {
      parts.push(`${name} je ${g(ctx, 'bio', 'bila')} ${description.toLowerCase()}.`)
    } else {
      parts.push(capitalize(description) + (description.endsWith('.') ? '' : '.'))
    }
  }

  if (funny === true) {
    let funnyText = `${g(ctx, 'Bio', 'Bila')} je duhovit${g(ctx, '', 'a')}`
    if (jokes) funnyText += ` — ${jokes}`
    funnyText += funnyText.endsWith('.') ? '' : '.'
    parts.push(funnyText)
  }

  return parts.join(' ')
}

function generateHobbiesParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const hobbies = str(getAnswerValue(answers, 'hob_1'))
  const talent = str(getAnswerValue(answers, 'hob_2'))

  if (hobbies) {
    parts.push(capitalize(hobbies) + (hobbies.endsWith('.') ? '' : '.'))
  }

  if (talent) {
    parts.push(capitalize(talent) + (talent.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateStoriesParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const story = str(getAnswerValue(answers, 'story_1'))
  const motto = str(getAnswerValue(answers, 'story_2'))
  const forFuture = str(getAnswerValue(answers, 'story_3'))

  if (story) {
    parts.push(capitalize(story) + (story.endsWith('.') ? '' : '.'))
  }
  if (motto) {
    parts.push(`${g(ctx, 'Njegov', 'Njen')} životni moto: „${motto}"`)
  }
  if (forFuture) {
    parts.push(capitalize(forFuture) + (forFuture.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

function generateLegacyParagraph(answers: Map<string, BioAnswer>, ctx: PersonContext): string {
  const parts: string[] = []

  const lastYears = str(getAnswerValue(answers, 'leg_1'))
  const legacy = str(getAnswerValue(answers, 'leg_2'))

  if (lastYears) {
    parts.push(capitalize(lastYears) + (lastYears.endsWith('.') ? '' : '.'))
  }
  if (legacy) {
    parts.push(capitalize(legacy) + (legacy.endsWith('.') ? '' : '.'))
  }

  return parts.join(' ')
}

const paragraphGenerators: Record<string, (answers: Map<string, BioAnswer>, ctx: PersonContext) => string> = {
  birth: generateBirthParagraph,
  childhood: generateChildhoodParagraph,
  education: generateEducationParagraph,
  career: generateCareerParagraph,
  love: generateLoveParagraph,
  family: generateFamilyParagraph,
  personality: generatePersonalityParagraph,
  hobbies: generateHobbiesParagraph,
  stories: generateStoriesParagraph,
  legacy: generateLegacyParagraph,
}

// ---- Post-processing / Polish ----

function polishBio(text: string, ctx: PersonContext): string {
  const name = ctx.firstName
  const lastName = ctx.lastName
  let result = text

  // Fix double periods
  result = result.replace(/\.{2,}/g, '.')

  // Fix period followed by no space
  result = result.replace(/\.([A-ZĐĆČŠŽa-zđćčšž])/g, '. $1')

  // Fix double spaces
  result = result.replace(/ {2,}/g, ' ')

  // Fix space before period
  result = result.replace(/ \./g, '.')

  // Fix ". ." pattern
  result = result.replace(/\. \./g, '.')

  // Capitalize name everywhere it appears (đorđe → Đorđe)
  if (name) {
    const nameLower = name.toLowerCase()
    const nameCapitalized = capitalize(name)
    // Replace standalone lowercase name at sentence boundaries
    result = result.replace(new RegExp(`(^|\\. |\\n)${escapeRegex(nameLower)}`, 'g'), (match, prefix) => {
      return prefix + nameCapitalized
    })
    // Also replace at the very beginning
    if (result.toLowerCase().startsWith(nameLower)) {
      result = nameCapitalized + result.slice(name.length)
    }
  }

  // Capitalize last name similarly
  if (lastName) {
    const lastNameLower = lastName.toLowerCase()
    const lastNameCapitalized = capitalize(lastName)
    result = result.replace(new RegExp(`(^|\\. |\\n)${escapeRegex(lastNameLower)}`, 'g'), (match, prefix) => {
      return prefix + lastNameCapitalized
    })
  }

  // Capitalize first letter of each sentence
  result = result.replace(/(^|[.!?]\s+)([a-zđćčšž])/g, (match, prefix, letter) => {
    return prefix + letter.toUpperCase()
  })

  // Capitalize after newlines
  result = result.replace(/(\n\s*)([a-zđćčšž])/g, (match, prefix, letter) => {
    return prefix + letter.toUpperCase()
  })

  // Fix " , " → ", "
  result = result.replace(/ ,/g, ',')

  // Fix double commas
  result = result.replace(/,{2,}/g, ',')

  // Fix lines with only whitespace between paragraphs
  result = result.replace(/\n\s*\n\s*\n/g, '\n\n')

  // Trim each paragraph
  result = result.split('\n\n').map(p => p.trim()).filter(p => p).join('\n\n')

  return result.trim()
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// ---- Composable ----

export function useBioWizard(personContext: Ref<PersonContext>) {
  const allTopics = buildTopics()

  const phase = ref<WizardPhase>('intro')
  const currentTopicIndex = ref(0)
  const currentQuestionIndex = ref(0)
  const answers = ref<Map<string, BioAnswer>>(new Map())
  const history = ref<string[]>([])
  const generatedBio = ref('')

  const visibleTopics = computed(() => {
    return allTopics.filter(t => !t.showWhen || t.showWhen(personContext.value))
  })

  const currentTopic = computed(() => {
    return visibleTopics.value[currentTopicIndex.value] || visibleTopics.value[0]
  })

  const visibleQuestions = computed(() => {
    if (!currentTopic.value) return []
    return currentTopic.value.questions.filter(q => {
      if (!q.showWhen) return true
      return q.showWhen(answers.value)
    })
  })

  const currentQuestion = computed(() => {
    return visibleQuestions.value[currentQuestionIndex.value] || null
  })

  const questionText = computed(() => {
    if (!currentQuestion.value) return ''
    return resolveText(currentQuestion.value.text, personContext.value)
  })

  const progress = computed(() => {
    const total = visibleTopics.value.length
    const completed = currentTopicIndex.value
    return {
      topicsCompleted: completed,
      topicsTotal: total,
      percentage: total > 0 ? Math.round((completed / total) * 100) : 0,
    }
  })

  const totalAnswered = computed(() => {
    let count = 0
    for (const a of answers.value.values()) {
      if (!a.skipped && a.value != null && a.value !== '') count++
    }
    return count
  })

  const totalSkipped = computed(() => {
    let count = 0
    for (const a of answers.value.values()) {
      if (a.skipped) count++
    }
    return count
  })

  const isLastQuestion = computed(() => {
    if (!currentTopic.value) return true
    const isLastInTopic = currentQuestionIndex.value >= visibleQuestions.value.length - 1
    const isLastTopic = currentTopicIndex.value >= visibleTopics.value.length - 1
    return isLastInTopic && isLastTopic
  })

  // ---- Actions ----

  function startQuiz() {
    phase.value = 'quiz'
    currentTopicIndex.value = 0
    currentQuestionIndex.value = 0
    answers.value = new Map()
    history.value = []
  }

  function moveToNext() {
    const newVisible = currentTopic.value.questions.filter(q => {
      if (!q.showWhen) return true
      return q.showWhen(answers.value)
    })

    const currentId = currentQuestion.value?.id
    let foundCurrent = false
    for (let i = 0; i < newVisible.length; i++) {
      if (newVisible[i].id === currentId) {
        foundCurrent = true
        continue
      }
      if (foundCurrent && !answers.value.has(newVisible[i].id)) {
        const idx = visibleQuestions.value.findIndex(q => q.id === newVisible[i].id)
        currentQuestionIndex.value = idx !== -1 ? idx : currentQuestionIndex.value + 1
        return
      }
    }

    moveToNextTopic()
  }

  function moveToNextTopic() {
    const nextTopicIdx = currentTopicIndex.value + 1
    if (nextTopicIdx >= visibleTopics.value.length) {
      generateBio()
      return
    }
    currentTopicIndex.value = nextTopicIdx
    currentQuestionIndex.value = 0
  }

  function answerQuestion(value: string | number | boolean) {
    if (!currentQuestion.value) return

    const qId = currentQuestion.value.id
    answers.value.set(qId, { questionId: qId, value, skipped: false })
    answers.value = new Map(answers.value)

    history.value.push(qId)
    moveToNext()
  }

  function skipQuestion() {
    if (!currentQuestion.value) return

    const qId = currentQuestion.value.id
    answers.value.set(qId, { questionId: qId, value: null, skipped: true })
    answers.value = new Map(answers.value)

    history.value.push(qId)
    moveToNext()
  }

  function nextTopic() {
    for (const q of visibleQuestions.value) {
      if (!answers.value.has(q.id)) {
        answers.value.set(q.id, { questionId: q.id, value: null, skipped: true })
      }
    }
    answers.value = new Map(answers.value)

    if (currentQuestion.value) {
      history.value.push(currentQuestion.value.id)
    }
    moveToNextTopic()
  }

  function goBack() {
    if (history.value.length === 0) return

    const prevId = history.value.pop()!
    answers.value.delete(prevId)
    answers.value = new Map(answers.value)

    for (let ti = 0; ti < visibleTopics.value.length; ti++) {
      const topic = visibleTopics.value[ti]
      const qi = topic.questions.findIndex(q => q.id === prevId)
      if (qi !== -1) {
        currentTopicIndex.value = ti
        const visQ = topic.questions.filter(q => {
          if (!q.showWhen) return true
          return q.showWhen(answers.value)
        })
        const visIdx = visQ.findIndex(q => q.id === prevId)
        currentQuestionIndex.value = visIdx !== -1 ? visIdx : 0
        phase.value = 'quiz'
        return
      }
    }
  }

  function generateBio() {
    phase.value = 'generating'

    setTimeout(() => {
      const paragraphs: string[] = []
      const ctx = personContext.value

      for (const topic of visibleTopics.value) {
        const generator = paragraphGenerators[topic.id]
        if (generator) {
          const paragraph = generator(answers.value, ctx)
          if (paragraph.trim()) {
            paragraphs.push(paragraph.trim())
          }
        }
      }

      const raw = paragraphs.join('\n\n')
      generatedBio.value = polishBio(raw, ctx)
      phase.value = 'preview'
    }, 800)
  }

  function reset() {
    phase.value = 'intro'
    currentTopicIndex.value = 0
    currentQuestionIndex.value = 0
    answers.value = new Map()
    history.value = []
    generatedBio.value = ''
  }

  return {
    phase,
    currentTopic,
    currentTopicIndex,
    currentQuestion,
    currentQuestionIndex,
    visibleTopics,
    visibleQuestions,
    progress,
    questionText,
    isLastQuestion,
    totalAnswered,
    totalSkipped,
    generatedBio,
    answers,
    history,
    startQuiz,
    answerQuestion,
    skipQuestion,
    nextTopic,
    goBack,
    generateBio,
    reset,
  }
}
