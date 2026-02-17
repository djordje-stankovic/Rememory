<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { lifeEventRepository } from '../../db/repositories/LifeEventRepository'
import { geocodingService } from '../../services/geocodingService'
import type { LifeEvent, LifeEventType } from '../../types'

const props = defineProps<{
  show: boolean
  personId: number
  birthYear: number | null
  existingEvents: LifeEvent[]
}>()

const emit = defineEmits<{
  close: []
  added: []
}>()

// Historical events for contextual suggestions
const historicalEvents = [
  { id: 'ww2', type: 'military' as LifeEventType, title: 'Drugi svetski rat', location: 'Jugoslavija', yearStart: 1941, yearEnd: 1945, desc: 'Okupacija i oslobođenje' },
  { id: 'sfrj', type: 'other' as LifeEventType, title: 'Osnivanje SFRJ', location: 'Jugoslavija', yearStart: 1945, desc: 'Nastanak socijalističke države' },
  { id: 'informbiro', type: 'other' as LifeEventType, title: 'Rezolucija Informbiroa', location: 'Jugoslavija', yearStart: 1948, desc: 'Sukob Tita i Staljina' },
  { id: 'tito-death', type: 'other' as LifeEventType, title: 'Smrt Josipa Broza Tita', location: 'Ljubljana', yearStart: 1980, desc: 'Kraj jedne ere u Jugoslaviji' },
  { id: 'yu-breakup', type: 'other' as LifeEventType, title: 'Raspad Jugoslavije', location: 'Jugoslavija', yearStart: 1991, desc: 'Početak ratova i raspad SFRJ' },
  { id: 'war-bosnia', type: 'military' as LifeEventType, title: 'Rat u Bosni i sankcije UN', location: 'Bosna i Hercegovina', yearStart: 1992, yearEnd: 1995, desc: 'Oružani sukob i sankcije' },
  { id: 'nato', type: 'military' as LifeEventType, title: 'NATO bombardovanje', location: 'Srbija i Crna Gora', yearStart: 1999, desc: '78 dana bombardovanja' },
  { id: 'oct5', type: 'other' as LifeEventType, title: '5. oktobar', location: 'Beograd', yearStart: 2000, desc: 'Pad režima i demokratske promene' },
  { id: 'djindjic', type: 'other' as LifeEventType, title: 'Ubistvo premijera Đinđića', location: 'Beograd', yearStart: 2003, desc: 'Atentat na Zorana Đinđića' },
  { id: 'montenegro', type: 'other' as LifeEventType, title: 'Nezavisnost Crne Gore', location: 'Crna Gora', yearStart: 2006, desc: 'Crna Gora proglasila nezavisnost' },
  { id: 'kosovo', type: 'other' as LifeEventType, title: 'Nezavisnost Kosova', location: 'Kosovo', yearStart: 2008, desc: 'Jednostrano proglašenje nezavisnosti' },
  { id: 'eu', type: 'other' as LifeEventType, title: 'Srbija kandidat za EU', location: 'Srbija', yearStart: 2012, desc: 'Status kandidata za članstvo' },
  { id: 'covid', type: 'other' as LifeEventType, title: 'COVID-19 pandemija', location: 'Srbija', yearStart: 2020, yearEnd: 2022, desc: 'Vanredno stanje i pandemija' },
]

const typeOptions: { value: LifeEventType; label: string; icon: string }[] = [
  { value: 'birth', label: 'Rođenje', icon: '👶' },
  { value: 'school', label: 'Obrazovanje', icon: '🎓' },
  { value: 'work', label: 'Posao', icon: '💼' },
  { value: 'marriage', label: 'Brak', icon: '💒' },
  { value: 'residence', label: 'Prebivalište', icon: '🏠' },
  { value: 'military', label: 'Vojska', icon: '🎖️' },
  { value: 'death', label: 'Smrt', icon: '🕊️' },
  { value: 'other', label: 'Ostalo', icon: '📍' },
]

// Form state
const form = ref({
  type: 'residence' as LifeEventType,
  location: '',
  yearStart: new Date().getFullYear(),
  yearEnd: undefined as number | undefined,
  description: '',
})
const isSaving = ref(false)

// Suggestion state
const showSuggestions = ref(false)
const skippedIds = ref<Set<string>>(new Set())
const suggIdx = ref(0)

// Compute time window for suggestions based on uncovered period
const suggestionWindow = computed(() => {
  const birth = props.birthYear || 1950
  const now = new Date().getFullYear()
  const sorted = [...props.existingEvents].sort((a, b) => a.yearStart - b.yearStart)

  if (sorted.length === 0) {
    return { from: birth, to: Math.min(birth + 20, now) }
  }

  let latestEnd = birth
  for (const e of sorted) {
    const end = e.yearEnd || e.yearStart
    if (end > latestEnd) latestEnd = end
  }

  return { from: latestEnd, to: Math.min(latestEnd + 20, now) }
})

// Available suggestions for current window
const windowSuggestions = computed(() => {
  const { from, to } = suggestionWindow.value
  const existingYears = new Set(props.existingEvents.map(e => e.yearStart))

  return historicalEvents.filter(h => {
    if (skippedIds.value.has(h.id)) return false
    if (existingYears.has(h.yearStart)) return false
    const hEnd = h.yearEnd || h.yearStart
    return h.yearStart <= to && hEnd >= from && h.yearStart >= (props.birthYear || 0)
  })
})

const currentSuggestion = computed(() => {
  const arr = windowSuggestions.value
  if (arr.length === 0) return null
  return arr[suggIdx.value % arr.length]
})

const hasMoreSuggestions = computed(() => windowSuggestions.value.length > 1)
const hasSuggestions = computed(() => windowSuggestions.value.length > 0)

function cycleSuggestion() {
  if (windowSuggestions.value.length > 1) {
    suggIdx.value = (suggIdx.value + 1) % windowSuggestions.value.length
  }
}

function skipSuggestion() {
  if (!currentSuggestion.value) return
  skippedIds.value = new Set([...skippedIds.value, currentSuggestion.value.id])
  suggIdx.value = 0
}

// Fill the form with suggestion data (user can edit before saving)
function useSuggestion() {
  const s = currentSuggestion.value
  if (!s) return
  form.value = {
    type: s.type,
    location: s.location,
    yearStart: s.yearStart,
    yearEnd: s.yearEnd,
    description: s.desc || '',
  }
  showSuggestions.value = false
}

async function save() {
  if (!form.value.location.trim() || isSaving.value) return
  isSaving.value = true
  try {
    let lat: number | undefined, lng: number | undefined
    const geo = await geocodingService.geocode(form.value.location.trim())
    if (geo) { lat = geo.lat; lng = geo.lng }

    await lifeEventRepository.create({
      personId: props.personId,
      type: form.value.type,
      location: form.value.location.trim(),
      lat, lng,
      yearStart: form.value.yearStart,
      yearEnd: form.value.yearEnd || undefined,
      description: form.value.description.trim() || undefined,
    })

    // Reset form but keep modal open for more entries
    form.value = { type: 'residence', location: '', yearStart: new Date().getFullYear(), yearEnd: undefined, description: '' }
    suggIdx.value = 0
    emit('added')
  } catch (e) {
    console.error('Error adding life event:', e)
  } finally {
    isSaving.value = false
  }
}

function getIcon(type: LifeEventType): string {
  return typeOptions.find(o => o.value === type)?.icon || '📍'
}

// Reset state when modal opens
watch(() => props.show, (open) => {
  if (open) {
    skippedIds.value = new Set()
    suggIdx.value = 0
    showSuggestions.value = false
    form.value = { type: 'residence', location: '', yearStart: new Date().getFullYear(), yearEnd: undefined, description: '' }
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="ale-modal">
      <div
        v-if="show"
        class="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        @click.self.stop="emit('close')"
      >
        <div class="ale-panel bg-theme-primary border border-theme rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
          <!-- Header -->
          <div class="flex items-center justify-between px-6 py-5 border-b border-theme">
            <div>
              <h3 class="text-lg font-semibold text-theme-primary">Dodaj u životni put</h3>
              <p class="text-xs text-theme-muted mt-0.5">Zabeleži važne trenutke i mesta</p>
            </div>
            <button @click="emit('close')" class="p-1.5 rounded-lg text-theme-muted hover:text-theme-primary hover:bg-theme-tertiary transition-all">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>

          <div class="overflow-y-auto flex-1 px-6 py-5 space-y-5">
            <!-- Suggestion panel (collapsible) -->
            <div v-if="hasSuggestions">
              <!-- Toggle button -->
              <button
                v-if="!showSuggestions"
                @click="showSuggestions = true"
                class="ale-suggestion-toggle w-full flex items-center gap-3 px-4 py-3 text-sm text-theme-muted border border-dashed border-theme rounded-xl hover:bg-theme-tertiary hover:border-[var(--accent-bg)]/40 transition-all"
              >
                <span class="ale-suggestion-icon flex items-center justify-center w-8 h-8 rounded-full bg-[var(--accent-bg)]/10">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-bg)" stroke-width="2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 3" />
                  </svg>
                </span>
                <span>
                  Pogledaj šta se dešavalo <strong class="text-theme-primary">{{ suggestionWindow.from }}–{{ suggestionWindow.to }}</strong> — možda te podseti
                </span>
              </button>

              <!-- Expanded suggestion card -->
              <div v-if="showSuggestions && currentSuggestion" class="ale-suggestion-card border border-theme rounded-xl overflow-hidden bg-theme-tertiary/50">
                <div class="px-4 py-2.5 bg-theme-tertiary border-b border-theme flex items-center justify-between">
                  <span class="text-[11px] font-semibold uppercase tracking-wider text-theme-muted">
                    Period {{ suggestionWindow.from }}–{{ suggestionWindow.to }}
                  </span>
                  <button @click="showSuggestions = false" class="p-1 rounded text-theme-muted hover:text-theme-primary transition-colors">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                  </button>
                </div>
                <div class="p-4">
                  <div class="flex items-start gap-4">
                    <span class="text-2xl mt-0.5">{{ getIcon(currentSuggestion.type) }}</span>
                    <div class="flex-1 min-w-0">
                      <div class="text-base font-semibold text-theme-primary">{{ currentSuggestion.title }}</div>
                      <div class="text-sm text-theme-muted tabular-nums mt-0.5">
                        {{ currentSuggestion.yearStart }}{{ currentSuggestion.yearEnd ? `–${currentSuggestion.yearEnd}` : '' }}
                        · {{ currentSuggestion.location }}
                      </div>
                      <div v-if="currentSuggestion.desc" class="text-xs text-theme-muted/70 mt-1">{{ currentSuggestion.desc }}</div>
                    </div>
                  </div>
                  <div class="flex gap-2 mt-4">
                    <button
                      @click="useSuggestion"
                      class="px-4 py-2 text-sm font-medium bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-lg hover:opacity-80 transition-opacity"
                    >
                      Koristi u formi
                    </button>
                    <button
                      @click="skipSuggestion"
                      class="px-4 py-2 text-sm text-theme-muted hover:text-theme-primary transition-colors"
                    >
                      Preskoči
                    </button>
                    <button
                      v-if="hasMoreSuggestions"
                      @click="cycleSuggestion"
                      class="px-4 py-2 text-sm text-theme-muted hover:text-theme-primary transition-colors ml-auto"
                    >
                      Sledeći ▸
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Entry form -->
            <div class="space-y-5">
              <!-- Type selection as visual chips -->
              <div>
                <label class="text-xs font-medium text-theme-muted uppercase tracking-wider block mb-3">Tip događaja</label>
                <div class="grid grid-cols-4 gap-2">
                  <button
                    v-for="opt in typeOptions"
                    :key="opt.value"
                    @click="form.type = opt.value"
                    class="ale-type-chip flex flex-col items-center gap-1.5 px-2 py-3 rounded-xl border transition-all"
                    :class="form.type === opt.value
                      ? 'border-[var(--accent-bg)] bg-[var(--accent-bg)]/10 text-theme-primary shadow-sm'
                      : 'border-theme bg-theme-secondary text-theme-muted hover:bg-theme-tertiary hover:text-theme-primary'"
                  >
                    <span class="text-xl">{{ opt.icon }}</span>
                    <span class="text-[11px] font-medium leading-tight">{{ opt.label }}</span>
                  </button>
                </div>
              </div>

              <!-- Location -->
              <div>
                <label class="text-xs font-medium text-theme-muted uppercase tracking-wider block mb-2">Lokacija</label>
                <div class="relative">
                  <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-theme-muted pointer-events-none">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                      <circle cx="12" cy="10" r="3"/>
                    </svg>
                  </span>
                  <input
                    v-model="form.location"
                    type="text"
                    placeholder="Npr. Beograd, Srbija"
                    class="w-full pl-10 pr-4 py-3 text-sm border border-theme bg-theme-secondary text-theme-primary rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent placeholder:text-theme-muted/50 transition-all"
                  />
                </div>
              </div>

              <!-- Year range -->
              <div class="grid grid-cols-2 gap-4">
                <div>
                  <label class="text-xs font-medium text-theme-muted uppercase tracking-wider block mb-2">Od godine</label>
                  <div class="relative">
                    <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-theme-muted pointer-events-none">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                        <line x1="16" y1="2" x2="16" y2="6"/>
                        <line x1="8" y1="2" x2="8" y2="6"/>
                        <line x1="3" y1="10" x2="21" y2="10"/>
                      </svg>
                    </span>
                    <input
                      v-model.number="form.yearStart"
                      type="number"
                      min="1700"
                      :max="new Date().getFullYear()"
                      class="w-full pl-10 pr-4 py-3 text-sm border border-theme bg-theme-secondary text-theme-primary rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent tabular-nums transition-all"
                    />
                  </div>
                </div>
                <div>
                  <label class="text-xs font-medium text-theme-muted uppercase tracking-wider block mb-2">Do godine <span class="opacity-50 normal-case">(opciono)</span></label>
                  <div class="relative">
                    <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-theme-muted pointer-events-none">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                        <line x1="16" y1="2" x2="16" y2="6"/>
                        <line x1="8" y1="2" x2="8" y2="6"/>
                        <line x1="3" y1="10" x2="21" y2="10"/>
                      </svg>
                    </span>
                    <input
                      v-model.number="form.yearEnd"
                      type="number"
                      min="1700"
                      :max="new Date().getFullYear() + 1"
                      placeholder="—"
                      class="w-full pl-10 pr-4 py-3 text-sm border border-theme bg-theme-secondary text-theme-primary rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent tabular-nums placeholder:text-center transition-all"
                    />
                  </div>
                </div>
              </div>

              <!-- Description -->
              <div>
                <label class="text-xs font-medium text-theme-muted uppercase tracking-wider block mb-2">Opis <span class="opacity-50 normal-case">(opciono)</span></label>
                <textarea
                  v-model="form.description"
                  rows="3"
                  placeholder="Ispričaj nešto o ovom periodu..."
                  class="w-full px-4 py-3 text-sm border border-theme bg-theme-secondary text-theme-primary rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent resize-none placeholder:text-theme-muted/50 transition-all"
                ></textarea>
              </div>

              <!-- Submit button -->
              <button
                @click="save"
                :disabled="!form.location.trim() || isSaving"
                class="ale-save-btn w-full py-3.5 text-sm font-semibold bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-xl hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <span v-if="isSaving" class="flex items-center justify-center gap-2">
                  <svg class="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" stroke-dasharray="32" stroke-linecap="round"/>
                  </svg>
                  Dodajem...
                </span>
                <span v-else>Dodaj događaj</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ale-modal-enter-active {
  transition: opacity 0.25s ease;
}
.ale-modal-enter-active .ale-panel {
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease;
}
.ale-modal-leave-active {
  transition: opacity 0.2s ease;
}
.ale-modal-leave-active .ale-panel {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.ale-modal-enter-from {
  opacity: 0;
}
.ale-modal-enter-from .ale-panel {
  opacity: 0;
  transform: translateY(20px) scale(0.97);
}
.ale-modal-leave-to {
  opacity: 0;
}
.ale-modal-leave-to .ale-panel {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}

.ale-type-chip {
  cursor: pointer;
  user-select: none;
}
.ale-type-chip:active {
  transform: scale(0.96);
}

.ale-save-btn:not(:disabled):hover {
  box-shadow: 0 4px 16px rgba(var(--accent-rgb, 0, 0, 0), 0.25);
}

.ale-suggestion-toggle:hover .ale-suggestion-icon {
  transform: scale(1.1);
}
.ale-suggestion-icon {
  transition: transform 0.2s ease;
}
</style>
