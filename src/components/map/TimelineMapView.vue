<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from '../../composables/useTheme'
import type L from 'leaflet'
import type { Person, LifeEvent } from '../../types'
import { getDisplayName } from '../../types'
import { lifeEventRepository } from '../../db/repositories/LifeEventRepository'
import { geocodingService } from '../../services/geocodingService'

const { t } = useI18n()
const { isDark } = useTheme()

const props = defineProps<{
  persons: Person[]
  profilePictures: Map<number, string>
  familyName: string
  canEdit: boolean
}>()

const emit = defineEmits<{
  close: []
  goHome: []
}>()

// ============ STATE ============
const mapContainer = ref<HTMLElement | null>(null)
const eventLogEl = ref<HTMLElement | null>(null)
const mapInstance = shallowRef<L.Map | null>(null)
const allLifeEvents = ref<LifeEvent[]>([])
const isLoading = ref(true)

// Timeline playback
const minYear = ref(1800)
const maxYear = ref(new Date().getFullYear())
const currentYear = ref(new Date().getFullYear())
const isPlaying = ref(false)
const isPausedOnEvent = ref(false)
const playSpeed = ref(1)
let playTimeout: ReturnType<typeof setTimeout> | null = null

// Leaflet layers
let markersLayer: L.LayerGroup | null = null
let linesLayer: L.LayerGroup | null = null

// Event log
interface LogEntry {
  id: number
  year: number
  type: 'birth' | 'death' | 'marriage' | 'move' | 'event'
  personName: string
  detail: string
}
const eventLog = ref<LogEntry[]>([])
let logIdCounter = 0

// ============ COMPUTED ============

const personIds = computed(() => new Set(props.persons.map(p => p.id).filter(Boolean) as number[]))

// Year range: derived from person birthDates AND life events
const yearRange = computed(() => {
  let earliest = new Date().getFullYear()
  let latest = 1800

  for (const p of props.persons) {
    if (p.birthDate) {
      const y = new Date(p.birthDate).getFullYear()
      if (!isNaN(y) && y < earliest) earliest = y
    }
    if (p.deathDate) {
      const y = new Date(p.deathDate).getFullYear()
      if (!isNaN(y) && y > latest) latest = y
    }
  }

  // Life events can extend both start and end
  for (const e of allLifeEvents.value) {
    if (e.yearStart < earliest) earliest = e.yearStart
    if (e.yearEnd && e.yearEnd > latest) latest = e.yearEnd
    if (e.yearStart > latest) latest = e.yearStart
  }

  if (earliest > latest) latest = earliest + 80
  return { min: earliest, max: Math.max(latest, new Date().getFullYear()) }
})

// Persons alive at current year
// If no birthDate on Person, fall back to earliest life event year
const visiblePersons = computed(() => {
  return props.persons.filter(p => {
    let by = p.birthDate ? new Date(p.birthDate).getFullYear() : null
    const dy = p.deathDate ? new Date(p.deathDate).getFullYear() : null

    // Fall back to earliest life event if no birthDate
    if (!by) {
      const events = allLifeEvents.value.filter(e => e.personId === p.id)
      if (events.length > 0) {
        by = Math.min(...events.map(e => e.yearStart))
      }
    }

    if (!by) return false
    if (by > currentYear.value) return false
    if (dy && dy < currentYear.value) return false
    return true
  })
})

// ============ EVENT DETECTION ============

function getEventsForYear(year: number): LogEntry[] {
  const entries: LogEntry[] = []

  for (const p of props.persons) {
    const name = getDisplayName(p)

    if (p.birthDate) {
      const y = new Date(p.birthDate).getFullYear()
      if (y === year) {
        entries.push({
          id: logIdCounter++, year, type: 'birth', personName: name,
          detail: p.birthPlace || ''
        })
      }
    }

    if (p.deathDate) {
      const y = new Date(p.deathDate).getFullYear()
      if (y === year) {
        entries.push({
          id: logIdCounter++, year, type: 'death', personName: name,
          detail: ''
        })
      }
    }
  }

  for (const e of allLifeEvents.value) {
    if (e.yearStart === year) {
      const person = props.persons.find(p => p.id === e.personId)
      if (!person) continue
      const name = getDisplayName(person)

      if (e.type === 'marriage') {
        entries.push({
          id: logIdCounter++, year, type: 'marriage', personName: name,
          detail: e.location
        })
      } else if (e.type !== 'birth' && e.type !== 'death') {
        entries.push({
          id: logIdCounter++, year, type: 'move', personName: name,
          detail: `${e.location}`
        })
      }
    }
  }

  return entries
}

// ============ LOCATION HELPERS ============

function getPersonLocationAtYear(personId: number, year: number): { lat: number; lng: number; label: string } | null {
  const events = allLifeEvents.value
    .filter(e => e.personId === personId && e.lat != null && e.lng != null)
    .sort((a, b) => a.yearStart - b.yearStart)

  let bestEvent: LifeEvent | null = null
  for (const ev of events) {
    if (ev.yearStart <= year) bestEvent = ev
  }

  if (bestEvent && bestEvent.lat != null && bestEvent.lng != null) {
    return { lat: bestEvent.lat, lng: bestEvent.lng, label: bestEvent.location }
  }

  const person = props.persons.find(p => p.id === personId)
  if (person?.residenceLat != null && person?.residenceLng != null) {
    return { lat: person.residenceLat, lng: person.residenceLng, label: person.residenceLocation || person.birthPlace || '' }
  }

  return null
}

function getPersonMovementPath(personId: number): { lat: number; lng: number }[] {
  return allLifeEvents.value
    .filter(e => e.personId === personId && e.lat != null && e.lng != null && e.yearStart <= currentYear.value)
    .sort((a, b) => a.yearStart - b.yearStart)
    .map(e => ({ lat: e.lat!, lng: e.lng! }))
}

// ============ MAP ============

async function initMap() {
  if (!mapContainer.value) return
  const leaflet = await import('leaflet')
  await import('leaflet/dist/leaflet.css')

  const map = leaflet.map(mapContainer.value, {
    center: [44.0, 20.5],
    zoom: 5,
    zoomControl: false,
  })

  // Place zoom controls at bottom-left so they don't overlap with top nav
  leaflet.control.zoom({ position: 'bottomleft' }).addTo(map)

  const tileUrl = isDark.value
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

  leaflet.tileLayer(tileUrl, {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19,
  }).addTo(map)

  markersLayer = leaflet.layerGroup().addTo(map)
  linesLayer = leaflet.layerGroup().addTo(map)
  mapInstance.value = map
}

async function updateMapDisplay() {
  if (!mapInstance.value || !markersLayer || !linesLayer) return
  const leaflet = await import('leaflet')

  markersLayer.clearLayers()
  linesLayer.clearLayers()

  const bounds: [number, number][] = []

  // Collect all person locations first, then deconflict overlaps
  interface MarkerInfo {
    person: Person
    lat: number
    lng: number
    label: string
  }
  const markerInfos: MarkerInfo[] = []

  for (const person of visiblePersons.value) {
    const loc = getPersonLocationAtYear(person.id!, currentYear.value)
    if (!loc) continue
    markerInfos.push({ person, lat: loc.lat, lng: loc.lng, label: loc.label })
  }

  // Group markers by location (within ~0.001 degrees ≈ 100m)
  const CLUSTER_THRESHOLD = 0.002
  const groups: MarkerInfo[][] = []
  const assigned = new Set<number>()

  for (let i = 0; i < markerInfos.length; i++) {
    if (assigned.has(i)) continue
    const group = [markerInfos[i]]
    assigned.add(i)
    for (let j = i + 1; j < markerInfos.length; j++) {
      if (assigned.has(j)) continue
      if (Math.abs(markerInfos[i].lat - markerInfos[j].lat) < CLUSTER_THRESHOLD &&
          Math.abs(markerInfos[i].lng - markerInfos[j].lng) < CLUSTER_THRESHOLD) {
        group.push(markerInfos[j])
        assigned.add(j)
      }
    }
    groups.push(group)
  }

  // Place markers with offset for overlapping groups
  for (const group of groups) {
    const centerLat = group[0].lat
    const centerLng = group[0].lng
    bounds.push([centerLat, centerLng])

    for (let i = 0; i < group.length; i++) {
      const { person } = group[i]
      let markerLat = centerLat
      let markerLng = centerLng

      // Spread markers in a circle if multiple at same location
      if (group.length > 1) {
        const angle = (2 * Math.PI * i) / group.length - Math.PI / 2
        const offsetDeg = 0.004 + group.length * 0.001 // spread increases with count
        markerLat = centerLat + Math.sin(angle) * offsetDeg
        markerLng = centerLng + Math.cos(angle) * offsetDeg * 1.5 // wider horizontally

        // Draw thin line from offset marker to actual location
        const line = leaflet.polyline(
          [[markerLat, markerLng], [centerLat, centerLng]],
          { color: '#94a3b8', weight: 1, opacity: 0.5, dashArray: '3, 3' }
        )
        linesLayer!.addLayer(line)
      }

      const picUrl = props.profilePictures.get(person.id!)
      const initials = (person.firstName[0] || '').toUpperCase() + (person.lastName[0] || '').toUpperCase()
      const name = getDisplayName(person)
      const birthYear = person.birthDate ? new Date(person.birthDate).getFullYear() : null
      const age = birthYear ? currentYear.value - birthYear : null

      const iconHtml = picUrl
        ? `<div class="tl-marker" style="background-image: url('${picUrl}')"><span class="tl-marker-label">${name}${age != null ? `, ${age}` : ''}</span></div>`
        : `<div class="tl-marker tl-marker-init">${initials}<span class="tl-marker-label">${name}${age != null ? `, ${age}` : ''}</span></div>`

      const icon = leaflet.divIcon({
        html: iconHtml,
        className: 'tl-marker-wrap',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      })

      const marker = leaflet.marker([markerLat, markerLng], { icon })
      markersLayer!.addLayer(marker)
    }

    // Movement trail lines (per person, unchanged)
    for (const { person } of group) {
      const path = getPersonMovementPath(person.id!)
      if (path.length >= 2) {
        const latLngs = path.map(p => leaflet.latLng(p.lat, p.lng))
        const polyline = leaflet.polyline(latLngs, {
          color: person.gender === 'female' ? '#ec4899' : '#3b82f6',
          weight: 2,
          opacity: 0.4,
          dashArray: '6, 4',
        })
        linesLayer!.addLayer(polyline)
      }
    }
  }

  // Fit bounds (only when not playing, to avoid jerky panning)
  if (bounds.length > 0 && !isPlaying.value) {
    if (bounds.length === 1) {
      mapInstance.value.setView(bounds[0] as [number, number], 10, { animate: true })
    } else {
      mapInstance.value.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [40, 40], animate: true })
    }
  }
}

// ============ PLAYBACK ============

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function togglePlay() {
  if (isPlaying.value) {
    stopPlay()
  } else {
    startPlay()
  }
}

function startPlay() {
  isPlaying.value = true
  isPausedOnEvent.value = false
  scheduleNext()
}

function scheduleNext() {
  playTimeout = setTimeout(advanceYear, 200)
}

async function advanceYear() {
  if (!isPlaying.value || currentYear.value >= maxYear.value) {
    stopPlay()
    return
  }

  currentYear.value += playSpeed.value

  // Detect events this year
  const yearEvents = getEventsForYear(currentYear.value)
  if (yearEvents.length > 0) {
    eventLog.value.push(...yearEvents)
    if (eventLog.value.length > 200) eventLog.value = eventLog.value.slice(-200)

    await nextTick()
    scrollEventLog()

    // Auto-pause on significant events
    const hasMajor = yearEvents.some(e => e.type === 'birth' || e.type === 'death' || e.type === 'marriage')
    if (hasMajor) {
      isPausedOnEvent.value = true
      await delay(2500)
      isPausedOnEvent.value = false
    } else {
      isPausedOnEvent.value = true
      await delay(1200)
      isPausedOnEvent.value = false
    }
  }

  if (isPlaying.value) {
    scheduleNext()
  }
}

function stopPlay() {
  isPlaying.value = false
  isPausedOnEvent.value = false
  if (playTimeout) {
    clearTimeout(playTimeout)
    playTimeout = null
  }
}

function cycleSpeed() {
  const speeds = [1, 2, 5, 10]
  const idx = speeds.indexOf(playSpeed.value)
  playSpeed.value = speeds[(idx + 1) % speeds.length]
}

function scrollEventLog() {
  if (eventLogEl.value) {
    eventLogEl.value.scrollTop = eventLogEl.value.scrollHeight
  }
}

// ============ DATA LOADING ============

async function loadData() {
  isLoading.value = true
  try {
    const allEvents = await lifeEventRepository.getAll()
    allLifeEvents.value = allEvents.filter(e => personIds.value.has(e.personId))

    for (const ev of allLifeEvents.value) {
      if (ev.lat == null && ev.location) {
        const geocoded = await geocodingService.geocode(ev.location)
        if (geocoded) {
          ev.lat = geocoded.lat
          ev.lng = geocoded.lng
          await lifeEventRepository.update(ev.id!, { lat: geocoded.lat, lng: geocoded.lng })
        }
      }
    }

    minYear.value = yearRange.value.min
    maxYear.value = yearRange.value.max
    currentYear.value = minYear.value
    eventLog.value = []
  } catch (error) {
    console.error('Error loading timeline data:', error)
  } finally {
    isLoading.value = false
  }
}

// ============ WATCHERS ============

watch(currentYear, () => {
  updateMapDisplay()
})

// ============ LIFECYCLE ============

onMounted(async () => {
  await loadData()
  await initMap()
  await updateMapDisplay()
})

onUnmounted(() => {
  stopPlay()
  if (mapInstance.value) {
    mapInstance.value.remove()
    mapInstance.value = null
  }
})

// Event type display helpers
function eventIcon(type: string) {
  switch (type) {
    case 'birth': return '*'
    case 'death': return '+'
    case 'marriage': return '~'
    case 'move': return '>'
    default: return '-'
  }
}

function eventLabel(type: string) {
  switch (type) {
    case 'birth': return 'born'
    case 'death': return 'died'
    case 'marriage': return 'married'
    case 'move': return 'moved'
    default: return ''
  }
}
</script>

<template>
  <div class="tl-overlay">
    <!-- Top bar: navigation + year counter -->
    <div class="tl-topbar">
      <!-- Left: navigation -->
      <div class="tl-nav">
        <!-- Home button -->
        <button @click="emit('goHome')" class="tl-nav-btn" title="Home">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
          </svg>
        </button>

        <!-- Back to tree -->
        <button @click="emit('close')" class="tl-nav-btn" title="Back to tree">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v18M12 7l-4 4M12 7l4 4M12 13l-6 5M12 13l6 5" />
          </svg>
        </button>

        <!-- Family name -->
        <div class="tl-family-pill">
          <span class="tl-family-label">{{ familyName }}</span>
          <span v-if="canEdit" class="tl-edit-badge">Can Edit</span>
        </div>
      </div>

      <!-- Center: year counter -->
      <div class="tl-year-box">
        <span class="tl-year-num">{{ currentYear }}</span>
        <span class="tl-year-sub">{{ visiblePersons.length }} {{ visiblePersons.length === 1 ? 'person' : 'people' }}</span>
        <span v-if="isPausedOnEvent" class="tl-paused-badge">paused</span>
      </div>

      <!-- Right: spacer to center the year box -->
      <div class="tl-nav" style="visibility: hidden;">
        <div class="tl-family-pill"><span>placeholder</span></div>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="isLoading" class="tl-loading">
      <div class="tl-spinner"></div>
      <p>{{ t('common.loading') }}</p>
    </div>

    <!-- Map -->
    <div ref="mapContainer" class="tl-map"></div>

    <!-- Event log (right side) -->
    <div class="tl-log-panel">
      <div class="tl-log-header">Events</div>
      <div ref="eventLogEl" class="tl-log-scroll">
        <div v-if="eventLog.length === 0" class="tl-log-empty">
          Press play to start the timeline
        </div>
        <div
          v-for="entry in eventLog"
          :key="entry.id"
          class="tl-log-entry"
          :class="`tl-log-${entry.type}`"
        >
          <span class="tl-log-year">{{ entry.year }}</span>
          <span class="tl-log-icon" :class="`tl-icon-${entry.type}`">{{ eventIcon(entry.type) }}</span>
          <span class="tl-log-text">
            <strong>{{ entry.personName }}</strong>
            {{ eventLabel(entry.type) }}
            <span v-if="entry.detail" class="tl-log-detail">{{ entry.detail }}</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Timeline controls (bottom) -->
    <div class="tl-controls">
      <button class="tl-play-btn" @click="togglePlay" :title="isPlaying ? 'Pause' : 'Play'">
        <svg v-if="!isPlaying" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z"/>
        </svg>
        <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
        </svg>
      </button>

      <span class="tl-ctrl-year">{{ minYear }}</span>

      <input
        type="range"
        class="tl-slider"
        :min="minYear"
        :max="maxYear"
        v-model.number="currentYear"
        @mousedown="stopPlay"
        @touchstart="stopPlay"
      />

      <span class="tl-ctrl-year">{{ maxYear }}</span>

      <button class="tl-speed-btn" @click="cycleSpeed" :title="`Speed: ${playSpeed}x`">
        {{ playSpeed }}x
      </button>
    </div>
  </div>
</template>

<style scoped>
/* ===== OVERLAY ===== */
.tl-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: var(--bg-primary, #ffffff);
  display: flex;
  flex-direction: column;
}

/* ===== TOP BAR ===== */
.tl-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2010;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  pointer-events: none;
}
.tl-topbar > * {
  pointer-events: auto;
}

/* Navigation buttons */
.tl-nav {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tl-nav-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-secondary, #f8fafc);
  border: 1px solid var(--border-color, #e2e8f0);
  border-radius: 10px;
  color: var(--text-secondary, #475569);
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0,0,0,0.08);
}
.tl-nav-btn:hover {
  background: var(--bg-tertiary, #f1f5f9);
  color: var(--text-primary, #1e293b);
}
.tl-family-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  background: var(--bg-secondary, #f8fafc);
  border: 1px solid var(--border-color, #e2e8f0);
  border-radius: 10px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.08);
}
.tl-family-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary, #1e293b);
}
.tl-edit-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: #dcfce7;
  color: #15803d;
}

/* ===== YEAR BOX (top center) ===== */
.tl-year-box {
  background: var(--bg-primary, #fff);
  border: 1px solid var(--border-color, #e2e8f0);
  border-radius: 10px;
  padding: 8px 20px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.12);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.tl-year-num {
  font-size: 28px;
  font-weight: 800;
  color: var(--text-primary, #1e293b);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.tl-year-sub {
  font-size: 11px;
  color: var(--text-muted, #94a3b8);
}
.tl-paused-badge {
  font-size: 10px;
  font-weight: 600;
  color: var(--accent-bg, #3b82f6);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  animation: pulse-opacity 1s ease-in-out infinite;
}

@keyframes pulse-opacity {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

/* ===== LOADING ===== */
.tl-loading {
  position: absolute;
  inset: 0;
  z-index: 2005;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary, #fff);
  color: var(--text-muted, #94a3b8);
}
.tl-spinner {
  width: 28px;
  height: 28px;
  border: 3px solid var(--border-color, #e2e8f0);
  border-top-color: var(--accent-bg, #3b82f6);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 10px;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* ===== MAP ===== */
.tl-map {
  flex: 1;
  width: 100%;
}

/* ===== EVENT LOG PANEL (right side) ===== */
.tl-log-panel {
  position: absolute;
  top: 60px;
  right: 12px;
  bottom: 64px;
  width: 240px;
  z-index: 2010;
  display: flex;
  flex-direction: column;
  background: var(--bg-primary, #fff);
  border: 1px solid var(--border-color, #e2e8f0);
  border-radius: 10px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.1);
  overflow: hidden;
  opacity: 0.92;
}
.tl-log-header {
  padding: 8px 12px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted, #94a3b8);
  border-bottom: 1px solid var(--border-color, #e2e8f0);
  flex-shrink: 0;
}
.tl-log-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 6px 0;
}
.tl-log-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted, #94a3b8);
}
.tl-log-entry {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 10px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--text-secondary, #475569);
  animation: log-fade-in 0.3s ease;
}
@keyframes log-fade-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.tl-log-year {
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted, #94a3b8);
  font-variant-numeric: tabular-nums;
  min-width: 32px;
  padding-top: 1px;
}
.tl-log-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
}
.tl-icon-birth { background: #22c55e; }
.tl-icon-death { background: #6b7280; }
.tl-icon-marriage { background: #ec4899; }
.tl-icon-move { background: #3b82f6; }
.tl-icon-event { background: #a855f7; }

.tl-log-text {
  flex: 1;
  min-width: 0;
}
.tl-log-text strong {
  color: var(--text-primary, #1e293b);
}
.tl-log-detail {
  display: block;
  font-size: 11px;
  color: var(--text-muted, #94a3b8);
  margin-top: 1px;
}

/* ===== CONTROLS (bottom) ===== */
.tl-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  background: var(--bg-primary, #fff);
  border-top: 1px solid var(--border-color, #e2e8f0);
  box-shadow: 0 -2px 8px rgba(0,0,0,0.06);
  flex-shrink: 0;
}
.tl-play-btn {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-bg, #3b82f6);
  color: white;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  flex-shrink: 0;
}
.tl-play-btn:hover { opacity: 0.85; }

.tl-ctrl-year {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted, #94a3b8);
  font-variant-numeric: tabular-nums;
  min-width: 36px;
  text-align: center;
}
.tl-speed-btn {
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted, #94a3b8);
  background: var(--bg-tertiary, #f1f5f9);
  border: 1px solid var(--border-color, #e2e8f0);
  border-radius: 6px;
  cursor: pointer;
  flex-shrink: 0;
}
.tl-speed-btn:hover { color: var(--text-primary, #1e293b); }

.tl-slider {
  flex: 1;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--border-color, #e2e8f0);
  border-radius: 3px;
  outline: none;
  cursor: pointer;
}
.tl-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  background: var(--accent-bg, #3b82f6);
  border-radius: 50%;
  cursor: pointer;
  border: 2px solid white;
  box-shadow: 0 1px 4px rgba(0,0,0,0.2);
}
.tl-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  background: var(--accent-bg, #3b82f6);
  border-radius: 50%;
  cursor: pointer;
  border: 2px solid white;
  box-shadow: 0 1px 4px rgba(0,0,0,0.2);
}

/* ===== DARK MODE ===== */
:root.dark .tl-nav-btn,
:root.dark .tl-family-pill {
  background: var(--bg-secondary, #1e293b);
  border-color: var(--border-color, #475569);
}
:root.dark .tl-edit-badge {
  background: #064e3b;
  color: #6ee7b7;
}
:root.dark .tl-year-box,
:root.dark .tl-controls,
:root.dark .tl-log-panel {
  background: var(--bg-primary, #1e293b);
  border-color: var(--border-color, #475569);
}
:root.dark .tl-loading {
  background: var(--bg-primary, #0f172a);
}
:root.dark .tl-log-header {
  border-color: var(--border-color, #475569);
}
</style>

<style>
/* Global styles for map markers (not scoped) */
.tl-marker-wrap {
  background: none !important;
  border: none !important;
}
.tl-marker {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 2px solid white;
  box-shadow: 0 2px 6px rgba(0,0,0,0.3);
  background-size: cover;
  background-position: center;
  background-color: var(--accent-bg, #3b82f6);
  position: relative;
  transition: transform 0.2s ease;
}
.tl-marker:hover {
  transform: scale(1.2);
  z-index: 100 !important;
}
.tl-marker-init {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: white;
}
/* Name label: hidden by default, shown on hover */
.tl-marker-label {
  display: none;
  position: absolute;
  bottom: 110%;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  background: rgba(0,0,0,0.8);
  color: #fff;
  font-size: 11px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 4px;
  pointer-events: none;
}
.tl-marker:hover .tl-marker-label {
  display: block;
}
</style>
