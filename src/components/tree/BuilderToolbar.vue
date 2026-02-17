<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { BuilderTool } from '../../types/treeBuilder'

const router = useRouter()
const { t } = useI18n()

defineProps<{
  activeTool: BuilderTool
  isBuilderMode: boolean
}>()

const emit = defineEmits<{
  'update:activeTool': [tool: BuilderTool]
  'exit-builder': []
  'start-drag-new': [event: MouseEvent]
  'reorganize': []
  'repair-generations': []
}>()

function handleAddClick(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  emit('start-drag-new', event)
}

function handleExit() {
  router.push('/')
}
</script>

<template>
  <div class="toolbar" v-if="isBuilderMode">
    <!-- Select button -->
    <button
      class="toolbar-btn"
      :class="{ active: activeTool === 'select' }"
      @click="emit('update:activeTool', 'select')"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
      </svg>
      {{ t('builder.select') }}
    </button>

    <!-- Add dot (click to start placing) -->
    <div class="add-dot-wrapper" @click="handleAddClick">
      <div class="add-dot">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
          <line x1="12" y1="6" x2="12" y2="18" />
          <line x1="6" y1="12" x2="18" y2="12" />
        </svg>
      </div>
      <span class="add-dot-label">{{ t('builder.addMember') }}</span>
    </div>

    <!-- Connect button -->
    <button
      class="toolbar-btn"
      :class="{ active: activeTool === 'connect' }"
      @click="emit('update:activeTool', 'connect')"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="12" r="3" />
        <line x1="9" y1="12" x2="15" y2="12" stroke-dasharray="2,2" />
      </svg>
      {{ t('builder.connect') }}
    </button>

    <!-- Reorganize button -->
    <button
      class="toolbar-btn reorganize-btn"
      @click="emit('reorganize')"
      :title="t('builder.reorganizeTitle')"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3z"/>
        <path d="M15 15h6v6h-6"/>
        <path d="M12 3v18M3 12h18"/>
      </svg>
      {{ t('builder.reorganize') }}
    </button>

    <!-- Repair generations button -->
    <button
      class="toolbar-btn repair-btn"
      @click="emit('repair-generations')"
      title="Popravi generacije - izracunaj iz veza"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
      </svg>
      Popravi
    </button>

    <div class="separator"></div>

    <!-- Exit button -->
    <button class="toolbar-btn exit-btn" @click="handleExit">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      {{ t('builder.back') }}
    </button>
  </div>
</template>

<style scoped>
.toolbar {
  position: fixed;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: white;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
  z-index: 1000;
}

.toolbar-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: none;
  background: transparent;
  color: #6b7280;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

.toolbar-btn svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.toolbar-btn.active {
  background: #dbeafe;
  color: #2563eb;
}

/* Add dot - visual circle that looks like a node */
.add-dot-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  cursor: grab;
  padding: 4px 10px;
  border-radius: 10px;
  transition: background 0.15s ease;
}

.add-dot-wrapper:hover {
  background: rgba(16, 185, 129, 0.08);
}

.add-dot-wrapper:hover .add-dot {
  border-color: #10b981;
  background: rgba(16, 185, 129, 0.12);
  transform: scale(1.08);
}

.add-dot-wrapper:active {
  cursor: grabbing;
}

.add-dot-wrapper:active .add-dot {
  transform: scale(0.95);
}

.add-dot {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2.5px dashed #94a3b8;
  background: rgba(148, 163, 184, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
  transition: all 0.2s ease;
}

.add-dot-label {
  font-size: 10px;
  font-weight: 600;
  color: #94a3b8;
  letter-spacing: 0.02em;
  user-select: none;
}

.reorganize-btn {
  background: #f0f9ff;
  color: #0369a1;
}

.reorganize-btn:hover {
  background: #e0f2fe;
}

.repair-btn {
  background: #fef3c7;
  color: #92400e;
}

.repair-btn:hover {
  background: #fde68a;
}

.exit-btn {
  color: #dc2626;
}

.separator {
  width: 1px;
  height: 24px;
  background: #e5e7eb;
  margin: 0 4px;
}

/* Dark mode - follows app theme via :root.dark class */
:root.dark .toolbar {
  background: #1f2937;
  border-color: #374151;
}

:root.dark .toolbar-btn {
  color: #9ca3af;
}

:root.dark .toolbar-btn.active {
  background: #1e3a5f;
  color: #60a5fa;
}

:root.dark .add-dot {
  border-color: #4b5563;
  background: rgba(75, 85, 99, 0.15);
  color: #9ca3af;
}

:root.dark .add-dot-wrapper:hover .add-dot {
  border-color: #34d399;
  background: rgba(52, 211, 153, 0.15);
}

:root.dark .add-dot-label {
  color: #6b7280;
}

:root.dark .separator {
  background: #374151;
}

:root.dark .exit-btn {
  color: #fca5a5;
}
</style>
