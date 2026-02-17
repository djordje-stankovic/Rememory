<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import { getLifeFrameEvents, categoryColors, type HistoricalEvent } from '../../services/historicalEvents'

const { t } = useI18n()

const props = defineProps<{
  person: Person
}>()

const birthYear = computed(() => {
  if (!props.person.birthDate) return null
  const d = new Date(props.person.birthDate)
  return isNaN(d.getTime()) ? null : d.getFullYear()
})

const deathYear = computed(() => {
  if (!props.person.deathDate) return null
  const d = new Date(props.person.deathDate)
  return isNaN(d.getTime()) ? null : d.getFullYear()
})

const events = computed<HistoricalEvent[]>(() => {
  if (!birthYear.value) return []
  return getLifeFrameEvents(
    birthYear.value,
    deathYear.value,
    props.person.birthPlace,
  )
})

const isAlive = computed(() => !props.person.deathDate)

const currentYear = new Date().getFullYear()

function getPersonAge(eventYear: number): number | null {
  if (!birthYear.value) return null
  const age = eventYear - birthYear.value
  return age >= 0 ? age : null
}

function getAgeText(eventYear: number): string {
  const age = getPersonAge(eventYear)
  if (age === null) return ''
  if (age === 0) return t('lifeFrame.bornThisYear')
  const gender = props.person.gender
  if (gender === 'male') return t('lifeFrame.ageMale', { age })
  if (gender === 'female') return t('lifeFrame.ageFemale', { age })
  return t('lifeFrame.ageNeutral', { age })
}

function getEventYearLabel(event: HistoricalEvent): string {
  if (event.yearEnd && event.yearEnd !== event.yearStart) {
    return `${event.yearStart}–${event.yearEnd}`
  }
  return String(event.yearStart)
}

function getCategoryColor(category: HistoricalEvent['category']): string {
  return categoryColors[category]
}
</script>

<template>
  <div class="life-frame-panel p-4">
    <!-- Empty state -->
    <div v-if="!birthYear" class="empty-state">
      <svg class="empty-icon" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="10"/>
        <polyline points="12 6 12 12 16 14"/>
      </svg>
      <p>{{ t('lifeFrame.emptyState') }}</p>
    </div>

    <!-- Timeline -->
    <div v-else class="timeline">
      <!-- Event count -->
      <div class="event-count">
        {{ t('lifeFrame.eventCount', { count: events.length }) }}
      </div>

      <!-- Birth marker -->
      <div class="timeline-marker birth-marker">
        <div class="marker-dot birth-dot"></div>
        <div class="marker-content">
          <span class="marker-year">{{ birthYear }}</span>
          <span class="marker-label">{{ t('lifeFrame.birthYear') }} — {{ getDisplayName(person) }}</span>
        </div>
      </div>

      <!-- Events -->
      <div
        v-for="(event, index) in events"
        :key="index"
        class="timeline-event"
      >
        <div
          class="event-line"
          :style="{ borderColor: getCategoryColor(event.category) }"
        ></div>
        <div
          class="event-dot"
          :style="{ backgroundColor: getCategoryColor(event.category) }"
        ></div>
        <div class="event-card" :class="index % 2 === 0 ? 'card-left' : 'card-right'">
          <div class="event-header">
            <span class="event-year">{{ getEventYearLabel(event) }}</span>
            <span
              class="event-category"
              :style="{ color: getCategoryColor(event.category), backgroundColor: getCategoryColor(event.category) + '18' }"
            >
              {{ t(event.titleKey.replace(event.titleKey.split('.').pop()!, '') + '').length ? '' : '' }}{{ t(`lifeFrame.category.${event.category}`) }}
            </span>
          </div>
          <h4 class="event-title">{{ t(event.titleKey) }}</h4>
          <p class="event-desc">{{ t(event.descKey) }}</p>
          <div v-if="getPersonAge(event.yearStart) !== null" class="event-age">
            {{ getAgeText(event.yearStart) }}
          </div>
        </div>
      </div>

      <!-- Death or Today marker -->
      <div class="timeline-marker end-marker">
        <div class="marker-dot" :class="isAlive ? 'today-dot' : 'death-dot'"></div>
        <div class="marker-content">
          <span class="marker-year">{{ isAlive ? currentYear : deathYear }}</span>
          <span class="marker-label">{{ isAlive ? t('lifeFrame.today') : t('lifeFrame.deathYear') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.life-frame-panel {
  padding-bottom: 24px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  text-align: center;
}

.empty-icon {
  color: var(--text-muted);
  margin-bottom: 12px;
  opacity: 0.5;
}

.empty-state p {
  font-size: 14px;
  color: var(--text-muted);
}

/* Event count */
.event-count {
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
  margin-bottom: 16px;
  padding: 6px 12px;
  background: var(--bg-tertiary);
  border-radius: 20px;
  display: inline-block;
}

/* Timeline */
.timeline {
  position: relative;
  padding-left: 24px;
}

.timeline::before {
  content: '';
  position: absolute;
  left: 11px;
  top: 40px;
  bottom: 20px;
  width: 2px;
  background: var(--border-color);
}

/* Markers (birth, death, today) */
.timeline-marker {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  z-index: 2;
}

.marker-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex-shrink: 0;
  margin-left: -13px;
  border: 2px solid var(--bg-primary);
  box-shadow: 0 0 0 2px var(--border-color);
}

.birth-dot {
  background: #16a34a;
  box-shadow: 0 0 0 2px #16a34a;
}

.death-dot {
  background: #6b7280;
  box-shadow: 0 0 0 2px #6b7280;
}

.today-dot {
  background: #2563eb;
  box-shadow: 0 0 0 2px #2563eb;
  animation: pulse-dot 2s infinite;
}

@keyframes pulse-dot {
  0%, 100% { box-shadow: 0 0 0 2px #2563eb; }
  50% { box-shadow: 0 0 0 4px #2563eb40; }
}

.marker-content {
  display: flex;
  flex-direction: column;
}

.marker-year {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
}

.marker-label {
  font-size: 12px;
  color: var(--text-muted);
}

/* Events */
.timeline-event {
  position: relative;
  padding: 4px 0;
  margin-left: -1px;
}

.event-line {
  position: absolute;
  left: -13px;
  top: 0;
  bottom: 0;
  width: 2px;
  border-left: 2px solid transparent;
  opacity: 0.3;
}

.event-dot {
  position: absolute;
  left: -18px;
  top: 18px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  z-index: 1;
}

.event-card {
  margin-left: 8px;
  padding: 10px 14px;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  transition: box-shadow 0.2s;
}

.event-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.event-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.event-year {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.event-category {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.event-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 4px;
  line-height: 1.3;
}

.event-desc {
  font-size: 12px;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.5;
}

.event-age {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 6px;
  font-style: italic;
}

/* Dark mode */
:root.dark .event-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}
</style>
