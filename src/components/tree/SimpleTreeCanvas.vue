<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import * as d3 from 'd3'
import type { Person, Relationship } from '../../types'
// Names are displayed directly from person.firstName/lastName
import type { GenerationZone, DraggingNode, PendingConnectionDrag } from '../../types/treeBuilder'
import { GENERATION_CONFIG } from '../../types/treeBuilder'
import { useAppearance } from '../../composables/useAppearance'
import GenerationZonesOverlay from './GenerationZonesOverlay.vue'
import DraggingNodePreview from './DraggingNodePreview.vue'
import ConnectionLine from './ConnectionLine.vue'

const { t } = useI18n()

// Appearance settings
const {
  nodeSize: settingsNodeSize,
  maleColor,
  femaleColor,
  neutralColor,
  showParticles,
  particleCount
} = useAppearance()

const props = defineProps<{
  persons: Person[]
  relationships: Relationship[]
  profilePictures: Map<number, string>
  selectedPersonId: number | null
  isBuilderMode: boolean
  isDraggingNewNode: boolean
  draggingNode: DraggingNode | null
  isConnecting: boolean
  connectionDrag: PendingConnectionDrag | null
  generationZones: GenerationZone[]
  activeTool: string
}>()

const emit = defineEmits<{
  'select-person': [personId: number]
  'edit-person': [personId: number]
  'start-connection': [personId: number, x: number, y: number]
  'hover-person': [personId: number | undefined]
  'reorder-person': [personId: number, newOrder: number, generation: number]
}>()

// Reorder state (click-to-select, move, click-to-place)
const isReorderMode = ref(false)
const reorderPersonId = ref<number | null>(null)
const reorderPersonGeneration = ref<number | null>(null)
const reorderCurrentX = ref(0)

const svgRef = ref<SVGSVGElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
const canvasWidth = ref(1200)
const canvasHeight = ref(800)
const centerY = ref(400)

// Particle system for background decoration
const particles = computed(() => {
  if (!showParticles.value) return []
  const particleList: Array<{ x: number; y: number; r: number; opacity: number }> = []
  // Generate particles based on settings
  for (let i = 0; i < particleCount.value; i++) {
    particleList.push({
      x: Math.random() * canvasWidth.value * 1.5,
      y: Math.random() * canvasHeight.value * 1.5,
      r: Math.random() * 1.5 + 0.5,
      opacity: Math.random() * 0.4 + 0.1
    })
  }
  return particleList
})

// D3 zoom behavior
let zoom: d3.ZoomBehavior<SVGSVGElement, unknown> | null = null
const transform = ref(d3.zoomIdentity)

// Layout configuration - use settings for node size
const NODE_RADIUS = computed(() => settingsNodeSize.value)
const NODE_GAP_X = 160
const GENERATION_HEIGHT = GENERATION_CONFIG.zoneHeight

// Group persons by generation
const personsByGeneration = computed(() => {
  const map = new Map<number, Person[]>()

  for (const person of props.persons) {
    const gen = person.treeGeneration ?? 0
    if (!map.has(gen)) {
      map.set(gen, [])
    }
    map.get(gen)!.push(person)
  }

  // Sort each generation by treeOrder
  for (const [, persons] of map.entries()) {
    persons.sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))
  }

  return map
})

// Calculate node positions
const nodePositions = computed(() => {
  const positions = new Map<number, { x: number; y: number }>()

  for (const [gen, persons] of personsByGeneration.value.entries()) {
    const y = centerY.value + (gen * GENERATION_HEIGHT)
    const totalWidth = (persons.length - 1) * NODE_GAP_X
    const startX = (canvasWidth.value - totalWidth) / 2

    persons.forEach((person, index) => {
      if (person.id) {
        // If this person is being moved (reorder mode), use current mouse position
        if (isReorderMode.value && reorderPersonId.value === person.id) {
          positions.set(person.id, {
            x: reorderCurrentX.value,
            y
          })
        } else {
          positions.set(person.id, {
            x: startX + index * NODE_GAP_X,
            y
          })
        }
      }
    })
  }

  return positions
})

// Get relationship lines with smart parent-child handling
const relationshipLines = computed(() => {
  const lines: Array<{
    x1: number; y1: number;
    x2: number; y2: number;
    type: string;
    key: string;
  }> = []

  // First, build a map of spouse pairs
  const spousePairs = new Map<number, number>() // personId -> spouseId
  for (const rel of props.relationships) {
    if (rel.type === 'spouse') {
      spousePairs.set(rel.personId1, rel.personId2)
      spousePairs.set(rel.personId2, rel.personId1)
    }
  }

  // Build a map of children to their parents
  const childToParents = new Map<number, number[]>()
  for (const rel of props.relationships) {
    if (rel.type === 'parent') {
      // personId1 is parent of personId2
      const childId = rel.personId2
      const parentId = rel.personId1
      if (!childToParents.has(childId)) {
        childToParents.set(childId, [])
      }
      childToParents.get(childId)!.push(parentId)
    } else if (rel.type === 'child') {
      // personId1 is child of personId2
      const childId = rel.personId1
      const parentId = rel.personId2
      if (!childToParents.has(childId)) {
        childToParents.set(childId, [])
      }
      childToParents.get(childId)!.push(parentId)
    }
  }

  // Track which parent-child connections we've already drawn
  const drawnParentChildKeys = new Set<string>()

  // Draw spouse lines
  const drawnSpouseKeys = new Set<string>()
  for (const rel of props.relationships) {
    if (rel.type === 'spouse') {
      const key = [rel.personId1, rel.personId2].sort().join('-') + '-spouse'
      if (drawnSpouseKeys.has(key)) continue
      drawnSpouseKeys.add(key)

      const pos1 = nodePositions.value.get(rel.personId1)
      const pos2 = nodePositions.value.get(rel.personId2)
      if (pos1 && pos2) {
        // Ensure left-to-right order
        const leftPos = pos1.x < pos2.x ? pos1 : pos2
        const rightPos = pos1.x < pos2.x ? pos2 : pos1
        lines.push({
          x1: leftPos.x + NODE_RADIUS.value,
          y1: leftPos.y,
          x2: rightPos.x - NODE_RADIUS.value,
          y2: rightPos.y,
          type: 'spouse',
          key
        })
      }
    }
  }

  // Draw parent-child lines
  for (const [childId, parentIds] of childToParents.entries()) {
    const childPos = nodePositions.value.get(childId)
    if (!childPos) continue

    // Check if this child has two parents who are spouses
    if (parentIds.length >= 2) {
      const parent1Id = parentIds[0]
      const parent2Id = parentIds[1]
      const areSpouses = spousePairs.get(parent1Id) === parent2Id

      if (areSpouses) {
        // Draw ONE line from midpoint between parents to child
        const parent1Pos = nodePositions.value.get(parent1Id)
        const parent2Pos = nodePositions.value.get(parent2Id)
        if (parent1Pos && parent2Pos) {
          const midX = (parent1Pos.x + parent2Pos.x) / 2
          const midY = parent1Pos.y // Assume same Y for spouses

          // Only draw if parents are above child
          if (midY < childPos.y) {
            const key = `couple-${[parent1Id, parent2Id].sort().join('-')}-child-${childId}`
            if (!drawnParentChildKeys.has(key)) {
              drawnParentChildKeys.add(key)
              lines.push({
                x1: midX,
                y1: midY + NODE_RADIUS.value,
                x2: childPos.x,
                y2: childPos.y - NODE_RADIUS.value,
                type: 'parent-child',
                key
              })
            }
          }
        }
        // Mark both parent connections as drawn
        drawnParentChildKeys.add(`${parent1Id}-${childId}`)
        drawnParentChildKeys.add(`${parent2Id}-${childId}`)
        continue
      }
    }

    // Single parent or parents not married - draw individual lines
    for (const parentId of parentIds) {
      const connectionKey = `${parentId}-${childId}`
      if (drawnParentChildKeys.has(connectionKey)) continue
      drawnParentChildKeys.add(connectionKey)

      const parentPos = nodePositions.value.get(parentId)
      if (parentPos && parentPos.y < childPos.y) {
        lines.push({
          x1: parentPos.x,
          y1: parentPos.y + NODE_RADIUS.value,
          x2: childPos.x,
          y2: childPos.y - NODE_RADIUS.value,
          type: 'parent-child',
          key: connectionKey
        })
      }
    }
  }

  return lines
})

// Initialize zoom
onMounted(() => {
  if (!svgRef.value) return

  zoom = d3.zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.3, 2])
    .on('zoom', (event) => {
      transform.value = event.transform
    })

  d3.select(svgRef.value).call(zoom)

  // Update canvas size on resize
  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      canvasWidth.value = entry.contentRect.width
      canvasHeight.value = entry.contentRect.height
      centerY.value = entry.contentRect.height / 2
    }
  })

  if (containerRef.value) {
    resizeObserver.observe(containerRef.value)
  }

  // ESC key handler to cancel reorder mode
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && isReorderMode.value) {
      cancelReorderMode()
    }
  }
  document.addEventListener('keydown', handleKeyDown)

  onUnmounted(() => {
    resizeObserver.disconnect()
    // Cleanup reorder mode listener if active
    document.removeEventListener('mousemove', handleReorderMouseMove)
    document.removeEventListener('keydown', handleKeyDown)
  })
})

// Handle node mousedown - used for connect mode to enable drag-style interaction
function handleNodeMouseDown(person: Person, event: MouseEvent) {
  if (!person.id) return

  if (props.activeTool === 'connect' && props.isBuilderMode) {
    // Stop propagation to prevent D3 zoom from interfering
    event.stopPropagation()
    event.preventDefault()

    const pos = nodePositions.value.get(person.id)
    if (pos) {
      emit('start-connection', person.id, pos.x, pos.y)
    }
  }
}

// Handle node click - used for selection or reorder toggle
function handleNodeClick(person: Person, event: MouseEvent) {
  if (!person.id) return

  // In connect mode, mousedown handles the interaction
  if (props.activeTool === 'connect' && props.isBuilderMode) {
    return
  }

  // In builder mode, single click toggles reorder mode
  if (props.isBuilderMode) {
    toggleReorderMode(person, event)
    return
  }

  emit('select-person', person.id)
}

// Handle node double-click (edit person)
function handleNodeDblClick(person: Person, event: MouseEvent) {
  if (!person.id) return
  event.stopPropagation()
  emit('edit-person', person.id)
}

// Handle node hover (for connection mode)
function handleNodeHover(person: Person | undefined) {
  emit('hover-person', person?.id)
}

// Toggle reorder mode for a person (click to select, click again to place)
function toggleReorderMode(person: Person, event: MouseEvent) {
  if (!person.id || !props.isBuilderMode) return

  event.stopPropagation()
  event.preventDefault()

  if (isReorderMode.value && reorderPersonId.value === person.id) {
    // Already moving this person - place them here
    placeReorderedPerson()
  } else if (isReorderMode.value) {
    // Moving different person - place current one first, then select new one
    placeReorderedPerson()
    startReorderMode(person)
  } else {
    // Start moving this person
    startReorderMode(person)
  }
}

function startReorderMode(person: Person) {
  if (!person.id) return

  const pos = nodePositions.value.get(person.id)
  if (!pos) return

  isReorderMode.value = true
  reorderPersonId.value = person.id
  reorderPersonGeneration.value = person.treeGeneration ?? 0
  reorderCurrentX.value = pos.x

  // Add mouse move listener
  document.addEventListener('mousemove', handleReorderMouseMove)
}

function handleReorderMouseMove(event: MouseEvent) {
  if (!isReorderMode.value || !svgRef.value) return

  const svgRect = svgRef.value.getBoundingClientRect()
  const mouseX = (event.clientX - svgRect.left - transform.value.x) / transform.value.k
  reorderCurrentX.value = mouseX
}

function placeReorderedPerson() {
  if (!isReorderMode.value || reorderPersonId.value === null || reorderPersonGeneration.value === null) {
    cancelReorderMode()
    return
  }

  // Calculate new order based on position relative to other nodes in same generation
  const gen = reorderPersonGeneration.value
  const personsInGen = personsByGeneration.value.get(gen) || []

  // Find where the node should be inserted
  let newOrder = 0
  const sortedByX = [...personsInGen]
    .filter(p => p.id !== reorderPersonId.value)
    .map(p => ({
      person: p,
      x: nodePositions.value.get(p.id!)?.x || 0
    }))
    .sort((a, b) => a.x - b.x)

  // Find insertion point
  for (let i = 0; i < sortedByX.length; i++) {
    if (reorderCurrentX.value < sortedByX[i].x) {
      newOrder = i
      break
    }
    newOrder = i + 1
  }

  emit('reorder-person', reorderPersonId.value, newOrder, gen)
  cancelReorderMode()
}

function cancelReorderMode() {
  isReorderMode.value = false
  reorderPersonId.value = null
  reorderPersonGeneration.value = null
  document.removeEventListener('mousemove', handleReorderMouseMove)
}

// Handle canvas click - place person if in reorder mode
function handleCanvasClick(event: MouseEvent) {
  if (isReorderMode.value) {
    placeReorderedPerson()
  }
}

// Get initials for placeholder
function getInitials(person: Person): string {
  const first = person.firstName?.[0] || ''
  const last = person.lastName?.[0] || ''
  return (first + last).toUpperCase()
}

// Get node color based on gender - use appearance settings
function getNodeColor(person: Person): string {
  if (person.gender === 'male') return maleColor.value
  if (person.gender === 'female') return femaleColor.value
  return neutralColor.value
}

// Expose coordinate conversion for parent components
defineExpose({
  screenToSvg(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: (screenX - transform.value.x) / transform.value.k,
      y: (screenY - transform.value.y) / transform.value.k
    }
  }
})
</script>

<template>
  <div ref="containerRef" class="tree-canvas-container">
    <svg
      ref="svgRef"
      :width="canvasWidth"
      :height="canvasHeight"
      class="tree-canvas"
      :class="{ 'reorder-active': isReorderMode }"
      @click="handleCanvasClick"
    >
      <!-- Background particles (decorative) -->
      <g class="particles">
        <circle
          v-for="(p, index) in particles"
          :key="`particle-${index}`"
          :cx="p.x"
          :cy="p.y"
          :r="p.r"
          class="particle"
          :style="{ opacity: p.opacity }"
        />
      </g>

      <!-- Main content group with zoom transform -->
      <g :transform="`translate(${transform.x}, ${transform.y}) scale(${transform.k})`">

        <!-- Generation zones (shown when dragging) -->
        <GenerationZonesOverlay
          :zones="generationZones"
          :is-dragging="isDraggingNewNode"
          :target-generation="draggingNode?.targetGeneration ?? null"
          :canvas-width="canvasWidth * 2"
        />

        <!-- Relationship lines -->
        <g class="relationship-lines" :class="{ 'builder-mode': isBuilderMode }">
          <template v-for="line in relationshipLines" :key="line.key">
            <!-- Spouse line (horizontal with heart) -->
            <g v-if="line.type === 'spouse'" class="spouse-line">
              <line
                :x1="line.x1"
                :y1="line.y1"
                :x2="line.x2"
                :y2="line.y2"
                class="spouse-connection"
                :stroke-width="isBuilderMode ? 3 : 2"
                stroke-dasharray="none"
              />
              <text
                :x="(line.x1 + line.x2) / 2"
                :y="line.y1 - 8"
                text-anchor="middle"
                class="heart-symbol"
              >♥</text>
            </g>

            <!-- Parent-child line (vertical with curve) -->
            <path
              v-else
              :d="`M ${line.x1} ${line.y1}
                   C ${line.x1} ${line.y1 + 50},
                     ${line.x2} ${line.y2 - 50},
                     ${line.x2} ${line.y2}`"
              fill="none"
              class="parent-child-connection"
              :stroke-width="isBuilderMode ? 2.5 : 2"
            />
          </template>
        </g>

        <!-- Person nodes -->
        <g class="person-nodes" :class="{ 'builder-mode': isBuilderMode }">
          <g
            v-for="person in persons"
            :key="person.id"
            class="person-node"
            :class="{
              selected: selectedPersonId === person.id,
              'connect-mode': activeTool === 'connect' && isBuilderMode,
              'reordering': isReorderMode && reorderPersonId === person.id
            }"
            :transform="`translate(${nodePositions.get(person.id!)?.x || 0}, ${nodePositions.get(person.id!)?.y || 0})`"
            @mousedown="handleNodeMouseDown(person, $event)"
            @click.stop="handleNodeClick(person, $event)"
            @dblclick="handleNodeDblClick(person, $event)"
            @mouseenter="handleNodeHover(person)"
            @mouseleave="handleNodeHover(undefined)"
          >
            <!-- Selection ring -->
            <circle
              v-if="selectedPersonId === person.id"
              r="48"
              class="selection-ring"
            />

            <!-- Node background -->
            <circle
              :r="NODE_RADIUS"
              :fill="getNodeColor(person)"
              class="node-bg"
            />

            <!-- Profile picture or initials -->
            <clipPath :id="`clip-${person.id}`">
              <circle :r="NODE_RADIUS - 3" />
            </clipPath>

            <image
              v-if="profilePictures.get(person.id!)"
              :href="profilePictures.get(person.id!)"
              :x="-NODE_RADIUS + 3"
              :y="-NODE_RADIUS + 3"
              :width="(NODE_RADIUS - 3) * 2"
              :height="(NODE_RADIUS - 3) * 2"
              :clip-path="`url(#clip-${person.id})`"
              preserveAspectRatio="xMidYMid slice"
            />

            <text
              v-else
              y="6"
              text-anchor="middle"
              class="node-initials"
            >{{ getInitials(person) }}</text>

            <!-- Name label - first name -->
            <text
              :y="NODE_RADIUS + 18"
              text-anchor="middle"
              class="node-name-first"
            >{{ person.firstName || '' }}</text>
            <!-- Name label - last name -->
            <text
              :y="NODE_RADIUS + 32"
              text-anchor="middle"
              class="node-name-last"
            >{{ person.lastName || '' }}</text>

            <!-- Connect mode indicator -->
            <circle
              v-if="activeTool === 'connect' && isBuilderMode"
              :r="NODE_RADIUS + 4"
              class="connect-indicator"
            />
          </g>
        </g>

        <!-- Dragging node preview -->
        <DraggingNodePreview :node="draggingNode" />

        <!-- Connection line being drawn -->
        <ConnectionLine :connection="connectionDrag" />

      </g>
    </svg>

    <!-- Empty state -->
    <div v-if="persons.length === 0" class="empty-state">
      <div class="empty-icon">🌳</div>
      <h3>{{ t('treeCanvas.emptyTree') }}</h3>
      <p>{{ t('treeCanvas.emptyHint') }}</p>
    </div>
  </div>
</template>

<style scoped>
.tree-canvas-container {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--color-surface-secondary);
}

.tree-canvas {
  display: block;
  cursor: grab;
}

.tree-canvas:active {
  cursor: grabbing;
}

/* Background particles */
.particles {
  pointer-events: none;
}

.particle {
  fill: rgba(148, 163, 184, 0.3);
  animation: twinkle 3s ease-in-out infinite;
}

.particle:nth-child(2n) {
  animation-delay: 0.5s;
}

.particle:nth-child(3n) {
  animation-delay: 1s;
}

.particle:nth-child(5n) {
  animation-delay: 1.5s;
}

@keyframes twinkle {
  0%, 100% { opacity: 0.1; }
  50% { opacity: 0.5; }
}

/* Relationship lines */
.spouse-connection {
  stroke: var(--color-primary);
}

.parent-child-connection {
  stroke: var(--color-text-secondary);
  opacity: 0.5;
}

.heart-symbol {
  fill: var(--color-primary);
  font-size: 14px;
}

/* Dark mode: slightly lighter lines for contrast */
:root.dark .parent-child-connection {
  opacity: 0.4;
}

/* Person nodes */
.person-node {
  cursor: pointer;
}

/* Show grab cursor in builder mode (except when connect tool is active) */
.person-nodes.builder-mode .person-node:not(.connect-mode) {
  cursor: grab;
}

.person-node.connect-mode {
  cursor: crosshair;
}

.person-node.reordering {
  cursor: move;
  opacity: 0.9;
}

.person-node.reordering .node-bg {
  filter: drop-shadow(0 4px 16px rgba(59, 130, 246, 0.6));
  stroke: #3b82f6;
  stroke-width: 3;
}

/* Canvas cursor when reorder mode is active */
.tree-canvas.reorder-active {
  cursor: crosshair;
}

.node-bg {
  filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.15));
}

.selection-ring {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 3;
  opacity: 0.6;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.4; r: 46; }
  50% { opacity: 0.8; r: 50; }
}

.node-initials {
  fill: white;
  font-size: 18px;
  font-weight: 600;
  user-select: none;
}

.node-name-first {
  fill: #1e293b;
  font-size: 13px;
  font-weight: 600;
  user-select: none;
}

.node-name-last {
  fill: #64748b;
  font-size: 11px;
  font-weight: 500;
  user-select: none;
}

/* Dark mode - follows app theme */
:root.dark .node-name-first {
  fill: #f1f5f9;
}

:root.dark .node-name-last {
  fill: #94a3b8;
}

:root.dark .particle {
  fill: rgba(255, 255, 255, 0.25);
}

.connect-indicator {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 2;
  stroke-dasharray: 4, 4;
  opacity: 0.6;
  animation: rotate 4s linear infinite;
}

@keyframes rotate {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -24; }
}

/* Empty state */
.empty-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.5;
}

.empty-state h3 {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.empty-state p {
  margin: 0;
  font-size: 14px;
  color: var(--color-text-tertiary);
}

/* Dark mode */
:root.dark .tree-canvas-container {
  background: var(--color-bg);
}

:root.dark .node-bg {
  filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.4));
}
</style>
