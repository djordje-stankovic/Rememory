<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useBioWizard, type PersonContext } from '../../composables/useBioWizard'
import { useSpellCheck, type SpellIssue } from '../../composables/useSpellCheck'

const props = defineProps<{
  show: boolean
  person: PersonContext
  existingBio?: string
}>()

const emit = defineEmits<{
  close: []
  bioGenerated: [bio: string]
}>()

const personRef = ref<PersonContext>(props.person)

watch(() => props.person, (val) => {
  personRef.value = val
}, { deep: true })

const {
  phase,
  currentTopic,
  currentQuestion,
  visibleTopics,
  progress,
  questionText,
  totalAnswered,
  totalSkipped,
  generatedBio,
  history,
  startQuiz,
  answerQuestion,
  skipQuestion,
  nextTopic,
  goBack,
  reset,
} = useBioWizard(personRef)

// Spell check
const {
  init: initSpellCheck,
  checkText,
  isLoading: spellLoading,
  isReady: spellReady,
  loadError: spellError,
} = useSpellCheck()

const spellIssues = ref<SpellIssue[]>([])
const activeIssueIdx = ref<number | null>(null)
const spellChecked = ref(false)

// Editable bio text in preview
const editableBio = ref('')

// Text input for text/number questions
const textInput = ref('')
const numberInput = ref<number | undefined>(undefined)

// Direction for card transition
const slideDirection = ref<'forward' | 'backward'>('forward')

// Reset inputs when question changes
watch(currentQuestion, () => {
  textInput.value = ''
  numberInput.value = undefined
})

// Reset wizard when modal opens
watch(() => props.show, (val) => {
  if (val) {
    reset()
    personRef.value = props.person
    spellIssues.value = []
    activeIssueIdx.value = null
    spellChecked.value = false
  }
})

// When generated bio changes (entering preview), set editable text
watch(generatedBio, (val) => {
  editableBio.value = val
  spellIssues.value = []
  activeIssueIdx.value = null
  spellChecked.value = false
})

function submitText() {
  if (!textInput.value.trim()) return
  slideDirection.value = 'forward'
  answerQuestion(textInput.value.trim())
}

function submitNumber() {
  if (numberInput.value == null) return
  slideDirection.value = 'forward'
  answerQuestion(numberInput.value)
}

function handleYesNo(val: boolean) {
  slideDirection.value = 'forward'
  answerQuestion(val)
}

function handleSelect(val: string) {
  slideDirection.value = 'forward'
  answerQuestion(val)
}

function handleSkip() {
  slideDirection.value = 'forward'
  skipQuestion()
}

function handleSkipTopic() {
  slideDirection.value = 'forward'
  nextTopic()
}

function handleBack() {
  slideDirection.value = 'backward'
  goBack()
}

function handleAddBio() {
  emit('bioGenerated', editableBio.value)
}

function handleClose() {
  emit('close')
}

// Spell check
async function runSpellCheck() {
  if (!spellReady.value) {
    await initSpellCheck()
  }
  if (spellReady.value) {
    spellIssues.value = checkText(editableBio.value)
    spellChecked.value = true
    activeIssueIdx.value = null
  }
}

function toggleIssueSuggestions(idx: number) {
  activeIssueIdx.value = activeIssueIdx.value === idx ? null : idx
}

function applySuggestion(issueIdx: number, suggestion: string) {
  const issue = spellIssues.value[issueIdx]
  if (!issue) return

  // Replace in the editable text
  const before = editableBio.value.substring(0, issue.index)
  const after = editableBio.value.substring(issue.index + issue.word.length)
  editableBio.value = before + suggestion + after

  // Re-run spell check to update positions
  spellIssues.value = checkText(editableBio.value)
  activeIssueIdx.value = null
}

function ignoreIssue(issueIdx: number) {
  spellIssues.value.splice(issueIdx, 1)
  activeIssueIdx.value = null
}

// Keyboard shortcuts
function handleKeydown(e: KeyboardEvent) {
  if (!props.show) return
  if (e.key === 'Escape') {
    handleClose()
  }
  if (phase.value === 'quiz' && currentQuestion.value) {
    if (currentQuestion.value.type === 'text' || currentQuestion.value.type === 'number') {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        if (currentQuestion.value.type === 'text') submitText()
        else submitNumber()
      }
    }
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onUnmounted(() => window.removeEventListener('keydown', handleKeydown))

// Topic dot state
function topicState(topicIdx: number): string {
  if (topicIdx < progress.value.topicsCompleted) return 'done'
  if (topicIdx === progress.value.topicsCompleted) return 'current'
  return 'pending'
}
</script>

<template>
  <Teleport to="body">
    <Transition name="wizard-modal">
      <div
        v-if="show"
        class="wizard-overlay"
        @click.self="handleClose"
      >
        <div class="wizard-container">
          <!-- Close button -->
          <button class="wizard-close-btn" @click="handleClose" title="Zatvori (Escape)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <!-- PHASE: intro -->
          <div v-if="phase === 'intro'" class="wizard-phase wizard-intro">
            <div class="intro-avatar">
              {{ person.firstName?.charAt(0) || '?' }}
            </div>
            <h2 class="intro-title">Bio Čarobnjak</h2>
            <p class="intro-subtitle">
              Hajde da zajedno napišemo biografiju za <strong>{{ person.firstName }}</strong>!
            </p>
            <p class="intro-hint">
              Odgovarajte na pitanja koliko znate.<br>
              Sve možete preskočiti — svaki odgovor je bonus!
            </p>
            <div class="intro-topics">
              <span v-for="topic in visibleTopics" :key="topic.id" class="intro-topic-chip">
                {{ topic.icon }} {{ topic.label }}
              </span>
            </div>
            <button class="start-btn" @click="startQuiz">
              Hajde da počnemo!
            </button>
          </div>

          <!-- PHASE: quiz -->
          <div v-if="phase === 'quiz'" class="wizard-phase wizard-quiz">
            <!-- Topic progress dots -->
            <div class="topic-progress">
              <div
                v-for="(topic, idx) in visibleTopics"
                :key="topic.id"
                class="topic-dot"
                :class="topicState(idx)"
                :title="topic.label"
              >
                {{ topic.icon }}
              </div>
            </div>

            <!-- Topic label -->
            <div class="topic-label">
              <span class="topic-icon">{{ currentTopic?.icon }}</span>
              <span class="topic-name">{{ currentTopic?.label }}</span>
            </div>

            <!-- Question card -->
            <Transition
              :name="slideDirection === 'forward' ? 'card-forward' : 'card-backward'"
              mode="out-in"
            >
              <div class="question-card" :key="currentQuestion?.id || 'empty'">
                <p class="question-text">{{ questionText }}</p>

                <!-- Text input -->
                <div v-if="currentQuestion?.type === 'text'" class="input-area">
                  <textarea
                    v-model="textInput"
                    :placeholder="currentQuestion.placeholder || 'Vaš odgovor...'"
                    rows="3"
                    class="wizard-textarea"
                    @keydown.enter.prevent="submitText"
                  />
                  <button
                    class="submit-btn"
                    :disabled="!textInput.trim()"
                    @click="submitText"
                  >
                    Dalje
                  </button>
                </div>

                <!-- Number input -->
                <div v-if="currentQuestion?.type === 'number'" class="input-area">
                  <input
                    v-model.number="numberInput"
                    type="number"
                    :placeholder="currentQuestion.placeholder || 'Unesite broj...'"
                    class="wizard-number-input"
                    @keydown.enter.prevent="submitNumber"
                  />
                  <button
                    class="submit-btn"
                    :disabled="numberInput == null"
                    @click="submitNumber"
                  >
                    Dalje
                  </button>
                </div>

                <!-- Yes/No buttons -->
                <div v-if="currentQuestion?.type === 'yesno'" class="yesno-area">
                  <button class="yesno-btn yes" @click="handleYesNo(true)">
                    Da
                  </button>
                  <button class="yesno-btn no" @click="handleYesNo(false)">
                    Ne
                  </button>
                </div>

                <!-- Select options -->
                <div v-if="currentQuestion?.type === 'select'" class="select-area">
                  <button
                    v-for="opt in currentQuestion.options"
                    :key="opt"
                    class="select-btn"
                    @click="handleSelect(opt)"
                  >
                    {{ opt }}
                  </button>
                </div>
              </div>
            </Transition>

            <!-- Action bar -->
            <div class="action-bar">
              <button
                v-if="history.length > 0"
                class="back-btn"
                @click="handleBack"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
                Nazad
              </button>
              <div class="action-spacer" />
              <button class="skip-btn" @click="handleSkip">
                Preskoči
              </button>
              <button class="skip-topic-btn" @click="handleSkipTopic">
                Preskoči temu
              </button>
            </div>

            <!-- Stats ribbon -->
            <div class="stats-ribbon">
              {{ totalAnswered }} odgovora &middot; {{ totalSkipped }} preskočeno
            </div>
          </div>

          <!-- PHASE: generating -->
          <div v-if="phase === 'generating'" class="wizard-phase wizard-generating">
            <div class="generating-dots">
              <span class="dot dot1" />
              <span class="dot dot2" />
              <span class="dot dot3" />
            </div>
            <p class="generating-text">Pišem biografiju...</p>
          </div>

          <!-- PHASE: preview -->
          <div v-if="phase === 'preview'" class="wizard-phase wizard-preview">
            <h3 class="preview-title">
              Biografija za {{ person.firstName }}
            </h3>

            <div v-if="editableBio" class="bio-edit-area">
              <textarea
                v-model="editableBio"
                class="bio-textarea"
                rows="10"
              />

              <!-- Spell check button -->
              <div class="spell-check-bar">
                <button
                  class="spell-check-btn"
                  :disabled="spellLoading"
                  @click="runSpellCheck"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {{ spellLoading ? 'Učitavam rečnik...' : 'Proveri pravopis' }}
                </button>
                <span v-if="spellChecked && spellIssues.length === 0" class="spell-ok">
                  Sve izgleda dobro!
                </span>
                <span v-if="spellChecked && spellIssues.length > 0" class="spell-count">
                  {{ spellIssues.length }} {{ spellIssues.length === 1 ? 'reč za proveru' : 'reči za proveru' }}
                </span>
                <span v-if="spellError" class="spell-error-msg">
                  Greška: {{ spellError }}
                </span>
              </div>

              <!-- Spell issues list -->
              <div v-if="spellIssues.length > 0" class="spell-issues">
                <div
                  v-for="(issue, idx) in spellIssues"
                  :key="idx"
                  class="spell-issue"
                  :class="{ expanded: activeIssueIdx === idx }"
                >
                  <div class="spell-issue-header" @click="toggleIssueSuggestions(idx)">
                    <span class="spell-issue-word">{{ issue.word }}</span>
                    <span v-if="issue.suggestions.length > 0" class="spell-issue-arrow">
                      {{ activeIssueIdx === idx ? '▲' : '▼' }}
                    </span>
                    <button class="spell-ignore-btn" @click.stop="ignoreIssue(idx)">
                      Ignoriši
                    </button>
                  </div>
                  <div v-if="activeIssueIdx === idx && issue.suggestions.length > 0" class="spell-suggestions">
                    <button
                      v-for="sugg in issue.suggestions"
                      :key="sugg"
                      class="spell-sugg-btn"
                      @click="applySuggestion(idx, sugg)"
                    >
                      {{ sugg }}
                    </button>
                  </div>
                  <div v-if="activeIssueIdx === idx && issue.suggestions.length === 0" class="spell-no-suggestions">
                    Nema predloga
                  </div>
                </div>
              </div>
            </div>

            <div v-else class="bio-preview empty">
              Nema dovoljno odgovora za generisanje biografije. Pokušajte ponovo i odgovorite na bar nekoliko pitanja.
            </div>

            <div class="preview-stats">
              Generisano iz {{ totalAnswered }} odgovora
            </div>

            <div class="preview-actions">
              <button
                v-if="editableBio"
                class="add-bio-btn"
                @click="handleAddBio"
              >
                Dodaj u biografiju
              </button>
              <button class="retry-btn" @click="reset">
                Ponovi kviz
              </button>
              <button class="cancel-btn" @click="handleClose">
                Zatvori
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* Overlay */
.wizard-overlay {
  position: fixed;
  inset: 0;
  z-index: 2100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}

/* Container */
.wizard-container {
  position: relative;
  width: 90vw;
  max-width: 540px;
  max-height: 85vh;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 20px;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.3);
  overflow-y: auto;
  overflow-x: hidden;
}

/* Close button */
.wizard-close-btn {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 10;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: var(--bg-primary);
  border-radius: 10px;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.2s;
}

.wizard-close-btn:hover {
  color: #ef4444;
}

/* Phase container */
.wizard-phase {
  padding: 40px 32px;
}

/* ====== INTRO ====== */
.wizard-intro {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.intro-avatar {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--color-primary), #8b5cf6);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32px;
  font-weight: 700;
  color: white;
  margin-bottom: 20px;
  box-shadow: 0 8px 24px rgba(59, 130, 246, 0.3);
}

.intro-title {
  font-family: 'Libre Baskerville', serif;
  font-size: 24px;
  font-weight: 700;
  color: var(--text-primary);
  margin: 0 0 12px;
}

.intro-subtitle {
  font-size: 16px;
  color: var(--text-secondary);
  margin: 0 0 8px;
  line-height: 1.5;
}

.intro-hint {
  font-size: 13px;
  color: var(--text-muted);
  margin: 0 0 24px;
  line-height: 1.6;
}

.intro-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  margin-bottom: 28px;
}

.intro-topic-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 20px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  font-size: 12px;
  color: var(--text-secondary);
}

.start-btn {
  padding: 14px 40px;
  border: none;
  border-radius: 14px;
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 4px 16px rgba(16, 185, 129, 0.3);
}

.start-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(16, 185, 129, 0.4);
}

/* ====== QUIZ ====== */
.wizard-quiz {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* Topic progress */
.topic-progress {
  display: flex;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.topic-dot {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 16px;
  border: 2px solid var(--border-color);
  background: var(--bg-primary);
  transition: all 0.3s;
  opacity: 0.4;
}

.topic-dot.current {
  opacity: 1;
  border-color: var(--color-primary);
  background: var(--bg-secondary);
  transform: scale(1.15);
  box-shadow: 0 2px 12px rgba(59, 130, 246, 0.25);
}

.topic-dot.done {
  opacity: 0.8;
  border-color: #10b981;
  background: rgba(16, 185, 129, 0.1);
}

/* Topic label */
.topic-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.topic-icon {
  font-size: 20px;
}

.topic-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* Question card */
.question-card {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  padding: 28px 24px;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.question-text {
  font-size: 18px;
  font-weight: 500;
  color: var(--text-primary);
  line-height: 1.5;
  margin: 0;
}

/* Text input area */
.input-area {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.wizard-textarea {
  width: 100%;
  padding: 12px 14px;
  border: 2px solid var(--border-color);
  border-radius: 12px;
  font-size: 15px;
  color: var(--text-primary);
  background: var(--bg-secondary);
  resize: vertical;
  min-height: 60px;
  box-sizing: border-box;
  transition: border-color 0.2s;
  font-family: inherit;
}

.wizard-textarea:focus {
  outline: none;
  border-color: var(--color-primary);
}

.wizard-textarea::placeholder {
  color: var(--text-muted);
}

.wizard-number-input {
  width: 100%;
  padding: 12px 14px;
  border: 2px solid var(--border-color);
  border-radius: 12px;
  font-size: 15px;
  color: var(--text-primary);
  background: var(--bg-secondary);
  box-sizing: border-box;
  transition: border-color 0.2s;
}

.wizard-number-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.wizard-number-input::placeholder {
  color: var(--text-muted);
}

.submit-btn {
  align-self: flex-end;
  padding: 10px 28px;
  border: none;
  border-radius: 10px;
  background: var(--color-primary);
  color: white;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.submit-btn:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
}

.submit-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* Yes/No buttons */
.yesno-area {
  display: flex;
  gap: 12px;
}

.yesno-btn {
  flex: 1;
  padding: 14px 20px;
  border: 2px solid var(--border-color);
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  background: var(--bg-secondary);
  color: var(--text-primary);
}

.yesno-btn.yes:hover {
  border-color: #10b981;
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}

.yesno-btn.no:hover {
  border-color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}

/* Select options */
.select-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.select-btn {
  padding: 12px 18px;
  border: 2px solid var(--border-color);
  border-radius: 12px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  background: var(--bg-secondary);
  color: var(--text-primary);
  text-align: left;
}

.select-btn:hover {
  border-color: var(--color-primary);
  background: rgba(59, 130, 246, 0.05);
  color: var(--color-primary);
}

/* Action bar */
.action-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.action-spacer {
  flex: 1;
}

.back-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 14px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.back-btn:hover {
  color: var(--text-primary);
  border-color: var(--text-muted);
}

.skip-btn {
  padding: 8px 16px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.skip-btn:hover {
  color: var(--text-secondary);
  border-color: var(--text-secondary);
}

.skip-topic-btn {
  padding: 8px 12px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.skip-topic-btn:hover {
  color: var(--text-secondary);
}

/* Stats ribbon */
.stats-ribbon {
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
  padding-top: 4px;
}

/* ====== GENERATING ====== */
.wizard-generating {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  gap: 24px;
}

.generating-dots {
  display: flex;
  gap: 10px;
}

.dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-primary);
  animation: bounce 1.2s infinite;
}

.dot2 { animation-delay: 0.2s; }
.dot3 { animation-delay: 0.4s; }

@keyframes bounce {
  0%, 80%, 100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  40% {
    transform: translateY(-16px);
    opacity: 1;
  }
}

.generating-text {
  font-size: 16px;
  color: var(--text-secondary);
  margin: 0;
}

/* ====== PREVIEW ====== */
.wizard-preview {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.preview-title {
  font-family: 'Libre Baskerville', serif;
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
  margin: 0;
  text-align: center;
}

.bio-edit-area {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bio-textarea {
  width: 100%;
  padding: 20px;
  border: 1px solid var(--border-color);
  border-radius: 14px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--text-primary);
  background: var(--bg-primary);
  resize: vertical;
  min-height: 180px;
  max-height: 400px;
  box-sizing: border-box;
  font-family: inherit;
  transition: border-color 0.2s;
}

.bio-textarea:focus {
  outline: none;
  border-color: var(--color-primary);
}

/* Spell check bar */
.spell-check-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.spell-check-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.spell-check-btn:hover:not(:disabled) {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.spell-check-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.spell-ok {
  font-size: 13px;
  color: #10b981;
  font-weight: 500;
}

.spell-count {
  font-size: 13px;
  color: #f59e0b;
  font-weight: 500;
}

.spell-error-msg {
  font-size: 12px;
  color: #ef4444;
}

/* Spell issues list */
.spell-issues {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 200px;
  overflow-y: auto;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  padding: 8px;
  background: var(--bg-primary);
}

.spell-issue {
  border-radius: 8px;
  transition: background 0.15s;
}

.spell-issue.expanded {
  background: var(--bg-secondary);
}

.spell-issue-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.15s;
}

.spell-issue-header:hover {
  background: var(--bg-secondary);
}

.spell-issue-word {
  font-size: 14px;
  font-weight: 600;
  color: #f59e0b;
  text-decoration: wavy underline #f59e0b;
  text-underline-offset: 3px;
}

.spell-issue-arrow {
  font-size: 10px;
  color: var(--text-muted);
}

.spell-ignore-btn {
  margin-left: auto;
  padding: 2px 10px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.spell-ignore-btn:hover {
  border-color: var(--text-secondary);
  color: var(--text-secondary);
}

.spell-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 10px 10px;
}

.spell-sugg-btn {
  padding: 4px 12px;
  border: 1px solid #10b981;
  border-radius: 6px;
  background: rgba(16, 185, 129, 0.08);
  color: #10b981;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.spell-sugg-btn:hover {
  background: #10b981;
  color: white;
}

.spell-no-suggestions {
  padding: 4px 10px 8px;
  font-size: 12px;
  color: var(--text-muted);
  font-style: italic;
}

.bio-preview.empty {
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 14px;
  padding: 24px;
  color: var(--text-muted);
  text-align: center;
  font-style: italic;
  font-size: 15px;
  line-height: 1.7;
}

.preview-stats {
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}

.preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
}

.add-bio-btn {
  padding: 12px 28px;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 4px 14px rgba(16, 185, 129, 0.3);
}

.add-bio-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 20px rgba(16, 185, 129, 0.4);
}

.retry-btn {
  padding: 12px 24px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.retry-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.cancel-btn {
  padding: 12px 20px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.cancel-btn:hover {
  color: var(--text-primary);
}

/* ====== CARD TRANSITIONS ====== */
.card-forward-enter-active,
.card-forward-leave-active,
.card-backward-enter-active,
.card-backward-leave-active {
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.card-forward-enter-from {
  opacity: 0;
  transform: translateX(30px);
}
.card-forward-leave-to {
  opacity: 0;
  transform: translateX(-30px);
}

.card-backward-enter-from {
  opacity: 0;
  transform: translateX(-30px);
}
.card-backward-leave-to {
  opacity: 0;
  transform: translateX(30px);
}

/* ====== MODAL TRANSITION ====== */
.wizard-modal-enter-active,
.wizard-modal-leave-active {
  transition: all 0.3s ease;
}

.wizard-modal-enter-active .wizard-container,
.wizard-modal-leave-active .wizard-container {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.wizard-modal-enter-from,
.wizard-modal-leave-to {
  opacity: 0;
}

.wizard-modal-enter-from .wizard-container {
  transform: scale(0.95) translateY(10px);
  opacity: 0;
}

.wizard-modal-leave-to .wizard-container {
  transform: scale(0.98);
  opacity: 0;
}

/* ====== RESPONSIVE ====== */
@media (max-width: 640px) {
  .wizard-container {
    width: 100vw;
    max-width: 100vw;
    max-height: 100vh;
    border-radius: 0;
  }

  .wizard-phase {
    padding: 24px 16px;
  }

  .question-text {
    font-size: 16px;
  }

  .topic-progress {
    gap: 4px;
  }

  .topic-dot {
    width: 28px;
    height: 28px;
    font-size: 13px;
  }

  .yesno-area {
    flex-direction: column;
  }

  .preview-actions {
    flex-direction: column;
  }

  .add-bio-btn,
  .retry-btn,
  .cancel-btn {
    width: 100%;
  }
}
</style>
