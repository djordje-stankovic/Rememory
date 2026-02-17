<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Person, Relationship } from '../../types'
import { getShortName } from '../../types'

const { t } = useI18n()

const props = defineProps<{
  persons: Person[]
  relationships: Relationship[]
  selectedPersonId: number | null
}>()

const emit = defineEmits<{
  'select-person': [personId: number]
}>()

// Get person by ID
function getPersonById(id: number): Person | undefined {
  return props.persons.find(p => p.id === id)
}

// Group relationships by type
const groupedRelationships = computed(() => {
  const spouses: Array<{ person1: Person; person2: Person }> = []
  const parentChild: Array<{ parent: Person; child: Person }> = []

  const processedSpouses = new Set<string>()

  for (const rel of props.relationships) {
    const person1 = getPersonById(rel.personId1)
    const person2 = getPersonById(rel.personId2)

    if (!person1 || !person2) continue

    if (rel.type === 'spouse') {
      const key = [rel.personId1, rel.personId2].sort().join('-')
      if (!processedSpouses.has(key)) {
        processedSpouses.add(key)
        spouses.push({ person1, person2 })
      }
    } else if (rel.type === 'parent') {
      parentChild.push({ parent: person1, child: person2 })
    } else if (rel.type === 'child') {
      parentChild.push({ parent: person2, child: person1 })
    }
  }

  return { spouses, parentChild }
})

// Stats
const stats = computed(() => ({
  totalPersons: props.persons.length,
  totalConnections: props.relationships.length,
  marriages: groupedRelationships.value.spouses.length,
  parentChildLinks: groupedRelationships.value.parentChild.length
}))

// Persons without connections
const unconnectedPersons = computed(() => {
  const connectedIds = new Set<number>()
  for (const rel of props.relationships) {
    connectedIds.add(rel.personId1)
    connectedIds.add(rel.personId2)
  }
  return props.persons.filter(p => p.id && !connectedIds.has(p.id))
})
</script>

<template>
  <div class="connections-sidebar" v-if="persons.length > 0">
    <!-- Header -->
    <div class="sidebar-header">
      <div class="header-icon">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
      </div>
      <span class="header-title">{{ t('connections.title') }}</span>
    </div>

    <!-- Stats -->
    <div class="stats-row">
      <div class="stat">
        <span class="stat-value">{{ stats.totalPersons }}</span>
        <span class="stat-label">{{ t('connections.persons') }}</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ stats.marriages }}</span>
        <span class="stat-label">{{ t('connections.marriages') }}</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ stats.parentChildLinks }}</span>
        <span class="stat-label">{{ t('connections.parentChild') }}</span>
      </div>
    </div>

    <!-- Unconnected warning -->
    <div class="unconnected-warning" v-if="unconnectedPersons.length > 0">
      <div class="warning-icon">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      </div>
      <div class="warning-text">
        <span class="warning-title">{{ t('connections.unconnected') }} ({{ unconnectedPersons.length }})</span>
        <div class="unconnected-list">
          <button
            v-for="person in unconnectedPersons"
            :key="person.id"
            class="unconnected-person"
            @click="emit('select-person', person.id!)"
          >
            {{ getShortName(person) }}
          </button>
        </div>
      </div>
    </div>

    <!-- Marriages -->
    <div class="section" v-if="groupedRelationships.spouses.length > 0">
      <div class="section-title">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
        {{ t('connections.marriagesSection') }}
      </div>
      <div class="connection-list">
        <div
          v-for="(marriage, idx) in groupedRelationships.spouses"
          :key="idx"
          class="connection-item spouse"
        >
          <button class="person-link" @click="emit('select-person', marriage.person1.id!)">
            {{ getShortName(marriage.person1) }}
          </button>
          <span class="connector">♥</span>
          <button class="person-link" @click="emit('select-person', marriage.person2.id!)">
            {{ getShortName(marriage.person2) }}
          </button>
        </div>
      </div>
    </div>

    <!-- Parent-Child -->
    <div class="section" v-if="groupedRelationships.parentChild.length > 0">
      <div class="section-title">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="5" r="3"/>
          <path d="M12 8v4"/>
          <circle cx="8" cy="17" r="2.5"/>
          <circle cx="16" cy="17" r="2.5"/>
          <path d="M12 12l-4 5M12 12l4 5"/>
        </svg>
        {{ t('connections.parentChildSection') }}
      </div>
      <div class="connection-list">
        <div
          v-for="(link, idx) in groupedRelationships.parentChild"
          :key="idx"
          class="connection-item parent-child"
        >
          <button class="person-link" @click="emit('select-person', link.parent.id!)">
            {{ getShortName(link.parent) }}
          </button>
          <span class="connector">→</span>
          <button class="person-link" @click="emit('select-person', link.child.id!)">
            {{ getShortName(link.child) }}
          </button>
        </div>
      </div>
    </div>

    <!-- Empty state -->
    <div class="empty-state" v-if="relationships.length === 0">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="6" cy="12" r="3"/>
        <circle cx="18" cy="12" r="3"/>
        <line x1="9" y1="12" x2="15" y2="12" stroke-dasharray="2,2"/>
      </svg>
      <p>{{ t('connections.noConnections') }}</p>
      <span>{{ t('connections.connectHint') }}</span>
    </div>

    <!-- Tip -->
    <div class="sidebar-tip">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
        <line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
      {{ t('connections.connectTip') }}
    </div>
  </div>
</template>

<style scoped>
.connections-sidebar {
  position: fixed;
  top: 80px;
  right: 16px;
  width: 260px;
  max-height: calc(100vh - 180px);
  background: #ffffff;
  border-radius: 16px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.12);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  z-index: 50;
}

.sidebar-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  border-bottom: 1px solid #e2e8f0;
}

.header-icon {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #dbeafe;
  color: #3b82f6;
  border-radius: 8px;
}

.header-title {
  font-size: 14px;
  font-weight: 600;
  color: #1e293b;
}

.stats-row {
  display: flex;
  padding: 12px 16px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.stat {
  flex: 1;
  text-align: center;
}

.stat-value {
  display: block;
  font-size: 18px;
  font-weight: 700;
  color: #1e293b;
}

.stat-label {
  font-size: 10px;
  color: #64748b;
  text-transform: uppercase;
}

.unconnected-warning {
  display: flex;
  gap: 10px;
  padding: 12px 16px;
  background: #fef3c7;
  border-bottom: 1px solid #fcd34d;
}

.warning-icon {
  color: #d97706;
  flex-shrink: 0;
  margin-top: 2px;
}

.warning-text {
  flex: 1;
}

.warning-title {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: #92400e;
  margin-bottom: 6px;
}

.unconnected-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.unconnected-person {
  padding: 2px 8px;
  background: #ffffff;
  border: 1px solid #fcd34d;
  border-radius: 10px;
  font-size: 11px;
  color: #92400e;
  cursor: pointer;
}

.unconnected-person:hover {
  background: #fef3c7;
}

.section {
  padding: 12px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.section-title svg {
  color: #94a3b8;
}

.connection-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 150px;
  overflow-y: auto;
}

.connection-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 8px;
  font-size: 12px;
}

.connection-item.spouse {
  background: #fdf2f8;
}

.connection-item.spouse .connector {
  color: #ec4899;
}

.connection-item.parent-child .connector {
  color: #3b82f6;
}

.person-link {
  background: none;
  border: none;
  padding: 0;
  color: #334155;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.person-link:hover {
  color: #3b82f6;
  text-decoration: underline;
}

.connector {
  font-size: 10px;
  color: #94a3b8;
}

.empty-state {
  padding: 24px 16px;
  text-align: center;
  color: #94a3b8;
}

.empty-state svg {
  margin-bottom: 8px;
}

.empty-state p {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
}

.empty-state span {
  font-size: 11px;
}

.sidebar-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: #f1f5f9;
  font-size: 11px;
  color: #64748b;
  margin-top: auto;
}

.sidebar-tip svg {
  flex-shrink: 0;
  opacity: 0.6;
}

/* Dark mode */
:root.dark .connections-sidebar {
  background: #1e293b;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.4);
}

:root.dark .sidebar-header {
  background: linear-gradient(135deg, #1e293b 0%, #334155 100%);
  border-color: #475569;
}

:root.dark .header-icon {
  background: #1e3a5f;
  color: #60a5fa;
}

:root.dark .header-title {
  color: #f1f5f9;
}

:root.dark .stats-row {
  background: #0f172a;
  border-color: #475569;
}

:root.dark .stat-value {
  color: #f1f5f9;
}

:root.dark .stat-label {
  color: #94a3b8;
}

:root.dark .unconnected-warning {
  background: #422006;
  border-color: #92400e;
}

:root.dark .warning-title {
  color: #fcd34d;
}

:root.dark .unconnected-person {
  background: #1e293b;
  border-color: #92400e;
  color: #fcd34d;
}

:root.dark .unconnected-person:hover {
  background: #422006;
}

:root.dark .section {
  border-color: #334155;
}

:root.dark .section-title {
  color: #94a3b8;
}

:root.dark .connection-item {
  background: #334155;
}

:root.dark .connection-item.spouse {
  background: #4a1d34;
}

:root.dark .person-link {
  color: #e2e8f0;
}

:root.dark .person-link:hover {
  color: #60a5fa;
}

:root.dark .empty-state {
  color: #64748b;
}

:root.dark .empty-state p {
  color: #94a3b8;
}

:root.dark .sidebar-tip {
  background: #0f172a;
  color: #94a3b8;
}

/* Hide on small screens */
@media (max-width: 900px) {
  .connections-sidebar {
    display: none;
  }
}
</style>
