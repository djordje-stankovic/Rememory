<script setup lang="ts">
import { computed } from 'vue'
import type { Person } from '../../types'
import { getDisplayName } from '../../types'
import type { ConnectionType } from '../../types/treeBuilder'

const props = defineProps<{
  isOpen: boolean
  fromPerson: Person | null
  toPerson: Person | null
}>()

const emit = defineEmits<{
  'close': []
  'select': [type: ConnectionType]
}>()

const fromName = computed(() => props.fromPerson ? getDisplayName(props.fromPerson) : '')
const toName = computed(() => props.toPerson ? getDisplayName(props.toPerson) : '')

// Determine which relationships make sense based on generations
const relationshipOptions = computed(() => {
  if (!props.fromPerson || !props.toPerson) return []

  const fromGen = props.fromPerson.treeGeneration ?? 0
  const toGen = props.toPerson.treeGeneration ?? 0
  const genDiff = toGen - fromGen

  const options: Array<{ type: ConnectionType; label: string; description: string; icon: string }> = []

  // Same generation - likely spouse
  if (genDiff === 0) {
    options.push({
      type: 'spouse',
      label: 'Supružnici',
      description: `${fromName.value} i ${toName.value} su u braku`,
      icon: 'heart'
    })
  }

  // toPerson is one generation below - fromPerson is parent
  if (genDiff === 1) {
    options.push({
      type: 'parent',
      label: 'Roditelj → Dete',
      description: `${fromName.value} je roditelj od ${toName.value}`,
      icon: 'parent'
    })
  }

  // toPerson is one generation above - fromPerson is child
  if (genDiff === -1) {
    options.push({
      type: 'child',
      label: 'Dete → Roditelj',
      description: `${fromName.value} je dete od ${toName.value}`,
      icon: 'child'
    })
  }

  // Allow all options regardless of generation (user knows best)
  if (options.length === 0) {
    options.push(
      {
        type: 'spouse',
        label: 'Supružnici',
        description: `${fromName.value} i ${toName.value} su u braku`,
        icon: 'heart'
      },
      {
        type: 'parent',
        label: 'Roditelj → Dete',
        description: `${fromName.value} je roditelj od ${toName.value}`,
        icon: 'parent'
      },
      {
        type: 'child',
        label: 'Dete → Roditelj',
        description: `${fromName.value} je dete od ${toName.value}`,
        icon: 'child'
      }
    )
  }

  return options
})

function selectType(type: ConnectionType) {
  emit('select', type)
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="isOpen" class="modal-backdrop" @click.self="emit('close')">
        <div class="modal-container">
          <!-- Header -->
          <div class="modal-header">
            <button class="back-btn" @click="emit('close')" title="Zatvori">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <div class="header-content">
              <h2>Poveži osobe</h2>
              <p>Izaberi vrstu veze</p>
            </div>
          </div>

          <!-- Connection Preview -->
          <div class="connection-preview">
            <div class="person-node from">
              <div class="node-avatar">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
              </div>
              <span class="node-name">{{ fromName }}</span>
            </div>

            <div class="connection-arrow">
              <svg width="40" height="24" viewBox="0 0 40 24">
                <line x1="0" y1="12" x2="32" y2="12" stroke="currentColor" stroke-width="2" stroke-dasharray="4,4"/>
                <polyline points="28,6 36,12 28,18" fill="none" stroke="currentColor" stroke-width="2"/>
              </svg>
            </div>

            <div class="person-node to">
              <div class="node-avatar">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
              </div>
              <span class="node-name">{{ toName }}</span>
            </div>
          </div>

          <!-- Options -->
          <div class="options-list">
            <button
              v-for="option in relationshipOptions"
              :key="option.type"
              class="option-card"
              :class="option.type"
              @click="selectType(option.type)"
            >
              <div class="option-icon">
                <!-- Heart icon for spouse -->
                <svg v-if="option.icon === 'heart'" width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
                <!-- Parent icon -->
                <svg v-else-if="option.icon === 'parent'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="5" r="3"/>
                  <path d="M12 8v4"/>
                  <circle cx="8" cy="17" r="2.5"/>
                  <circle cx="16" cy="17" r="2.5"/>
                  <path d="M12 12l-4 5M12 12l4 5"/>
                </svg>
                <!-- Child icon -->
                <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="8" cy="5" r="2.5"/>
                  <circle cx="16" cy="5" r="2.5"/>
                  <path d="M8 7.5l4 5M16 7.5l-4 5"/>
                  <path d="M12 12.5v4"/>
                  <circle cx="12" cy="19" r="3"/>
                </svg>
              </div>
              <div class="option-text">
                <span class="option-label">{{ option.label }}</span>
                <span class="option-description">{{ option.description }}</span>
              </div>
              <div class="option-arrow">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6"/>
                </svg>
              </div>
            </button>
          </div>

          <!-- Cancel -->
          <button class="cancel-btn" @click="emit('close')">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
            Odustani
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.modal-container {
  background: #ffffff;
  border-radius: 24px;
  width: 100%;
  max-width: 440px;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

/* Header */
.modal-header {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px 24px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  border-bottom: 1px solid #e2e8f0;
}

.back-btn {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #ffffff;
  border-radius: 10px;
  color: #64748b;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  flex-shrink: 0;
}

.back-btn:hover {
  color: #ef4444;
  background: #fef2f2;
}

.header-content {
  flex: 1;
}

.header-content h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #1e293b;
}

.header-content p {
  margin: 4px 0 0;
  font-size: 14px;
  color: #64748b;
}

/* Connection Preview */
.connection-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: #f8fafc;
}

.person-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.node-avatar {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #e2e8f0;
  color: #64748b;
}

.person-node.from .node-avatar {
  background: #dbeafe;
  color: #3b82f6;
}

.person-node.to .node-avatar {
  background: #dcfce7;
  color: #16a34a;
}

.node-name {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  max-width: 100px;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.connection-arrow {
  color: #94a3b8;
}

/* Options */
.options-list {
  padding: 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.option-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
  border: 2px solid #e2e8f0;
  border-radius: 14px;
  background: #ffffff;
  cursor: pointer;
  text-align: left;
}

.option-card:hover {
  border-color: #3b82f6;
  background: #f8fafc;
}

.option-card.spouse:hover {
  border-color: #ec4899;
  background: #fdf2f8;
}

.option-card.spouse:hover .option-icon {
  background: #ec4899;
  color: white;
}

.option-card.parent:hover .option-icon,
.option-card.child:hover .option-icon {
  background: #3b82f6;
  color: white;
}

.option-icon {
  width: 52px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: #f1f5f9;
  color: #64748b;
  flex-shrink: 0;
}

.option-card.spouse .option-icon {
  color: #ec4899;
}

.option-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.option-label {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
}

.option-description {
  font-size: 12px;
  color: #64748b;
}

.option-arrow {
  color: #cbd5e1;
}

.option-card:hover .option-arrow {
  color: #3b82f6;
}

.option-card.spouse:hover .option-arrow {
  color: #ec4899;
}

/* Cancel */
.cancel-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: calc(100% - 48px);
  margin: 0 24px 24px;
  padding: 14px;
  background: #f1f5f9;
  border: none;
  border-radius: 12px;
  color: #64748b;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.cancel-btn:hover {
  background: #e2e8f0;
  color: #334155;
}

/* Transitions */
.modal-enter-active,
.modal-leave-active {
  transition: all 0.3s ease;
}

.modal-enter-active .modal-container,
.modal-leave-active .modal-container {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-container {
  transform: scale(0.9) translateY(20px);
  opacity: 0;
}

.modal-leave-to .modal-container {
  transform: scale(0.95);
  opacity: 0;
}

/* Dark mode */
:root.dark .modal-container {
  background: #1e293b;
}

:root.dark .modal-header {
  background: linear-gradient(135deg, #1e293b 0%, #334155 100%);
  border-color: #475569;
}

:root.dark .back-btn {
  background: #334155;
  color: #94a3b8;
}

:root.dark .back-btn:hover {
  background: #7f1d1d;
  color: #fca5a5;
}

:root.dark .header-content h2 {
  color: #f1f5f9;
}

:root.dark .header-content p {
  color: #94a3b8;
}

:root.dark .connection-preview {
  background: #0f172a;
}

:root.dark .node-avatar {
  background: #334155;
  color: #94a3b8;
}

:root.dark .person-node.from .node-avatar {
  background: #1e3a5f;
  color: #60a5fa;
}

:root.dark .person-node.to .node-avatar {
  background: #14532d;
  color: #4ade80;
}

:root.dark .node-name {
  color: #e2e8f0;
}

:root.dark .connection-arrow {
  color: #475569;
}

:root.dark .option-card {
  background: #334155;
  border-color: #475569;
}

:root.dark .option-card:hover {
  background: #1e3a5f;
  border-color: #3b82f6;
}

:root.dark .option-card.spouse:hover {
  background: #4a1d34;
  border-color: #ec4899;
}

:root.dark .option-icon {
  background: #475569;
  color: #94a3b8;
}

:root.dark .option-label {
  color: #f1f5f9;
}

:root.dark .option-description {
  color: #94a3b8;
}

:root.dark .option-arrow {
  color: #475569;
}

:root.dark .cancel-btn {
  background: #334155;
  color: #94a3b8;
}

:root.dark .cancel-btn:hover {
  background: #475569;
  color: #f1f5f9;
}
</style>
