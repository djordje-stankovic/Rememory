<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { useTreeBuilder } from '../../composables/useTreeBuilder'
import { useFamilyTree } from '../../composables/useFamilyTree'
import { useNameAutocorrect, type ParsedName } from '../../composables/useNameAutocorrect'
import { HOTSPOT_POSITIONS, BUILDER_CONFIG } from '../../types/treeBuilder'
import type { ConnectionType } from '../../types/treeBuilder'
import QuickPersonForm from './QuickPersonForm.vue'

const props = defineProps<{
  svgWidth: number
  svgHeight: number
  transform: { x: number; y: number; k: number }
  svgContainer: HTMLElement | null
}>()

const emit = defineEmits<{
  (e: 'canvas-click', x: number, y: number): void
  (e: 'target-click', personId: number): void
  (e: 'node-click', personId: number): void
  (e: 'expand-node', personId: number, connectionType: ConnectionType, nodeX: number, nodeY: number): void
  (e: 'add-child-to-marriage', parent1Id: number, parent2Id: number, marriageCenterX: number, marriageCenterY: number): void
  (e: 'zoom', deltaY: number, deltaMode: number, clientX: number, clientY: number): void
  (e: 'pan', dx: number, dy: number): void
  (e: 'pan-start'): void
  (e: 'pan-end'): void
}>()

const {
  isBuilderMode,
  activeTool,
  pendingNode,
  pendingConnections,
  isTargetingMode,
  targetingType,
  validTargetIds,
  canShowHotspots,
  isEditingExisting,
  startTargeting,
  cancelTargeting
} = useTreeBuilder()

const { profilePictures, allPersons, getSpouses, hasParents } = useFamilyTree()

// Quick name entry
const { isLoading: isParsingName, parseFullName } = useNameAutocorrect()
const quickNameInput = ref('')
const quickNameInputEl = ref<HTMLInputElement | null>(null)

// Focus input when pending node appears (new node only)
watch(() => pendingNode.value, (newNode, oldNode) => {
  console.log('[Overlay] pendingNode changed:', {
    hasNew: !!newNode,
    hasOld: !!oldNode,
    isEditingExisting: isEditingExisting.value,
    showQuickInput: showQuickInput.value
  })
  if (newNode && !isEditingExisting.value && !oldNode) {
    quickNameInput.value = ''
    showQuickInput.value = true
    console.log('[Overlay] Showing quick input, position:', pendingNodeScreenPos.value)
    setTimeout(() => {
      console.log('[Overlay] Input element:', quickNameInputEl.value)
      quickNameInputEl.value?.focus()
    }, 100)
  }
})

const showQuickInput = ref(true)
const showQuickForm = ref(false)
const parsedNameData = ref<ParsedName | null>(null)

async function handleQuickNameSubmit() {
  console.log('[QuickInput] Submit:', quickNameInput.value, 'pendingNode:', !!pendingNode.value)
  if (!quickNameInput.value.trim() || !pendingNode.value) return

  try {
    const result = await parseFullName(quickNameInput.value)
    console.log('[QuickInput] Parse result:', result)
    if (result) {
      // Store parsed data and show the quick confirmation form
      parsedNameData.value = result
      showQuickInput.value = false
      showQuickForm.value = true
      console.log('[QuickInput] Showing quick form:', showQuickForm.value, parsedNameData.value)
    } else {
      console.log('[QuickInput] No result from parsing')
    }
  } catch (err) {
    console.error('[QuickInput] Error:', err)
  }
}

function handleQuickFormConfirm(data: { firstName: string; lastName: string; gender: 'male' | 'female'; familyName: string }) {
  if (!pendingNode.value) return

  // Update the pending node with confirmed data
  pendingNode.value.formData.firstName = data.firstName
  pendingNode.value.formData.lastName = data.lastName
  pendingNode.value.formData.gender = data.gender

  // Store family name for later use (will be used when saving)
  // For now we just log it - the actual family assignment happens in the save flow
  console.log('[QuickForm] Confirmed:', data)

  quickNameInput.value = ''
  showQuickForm.value = false
  parsedNameData.value = null
}

function handleQuickFormCancel() {
  showQuickForm.value = false
  showQuickInput.value = true
  parsedNameData.value = null
}

// Track node positions from DOM
const nodePositions = ref<Map<number, { x: number; y: number }>>(new Map())

// Query DOM for actual node positions
const updateNodePositionsFromDOM = () => {
  if (!props.svgContainer) return

  const newPositions = new Map<number, { x: number; y: number }>()

  // Query all person-node elements
  const nodes = props.svgContainer.querySelectorAll('g.person-node')

  nodes.forEach((node) => {
    const personIdStr = node.getAttribute('data-person-id')
    if (!personIdStr) return

    const personId = parseInt(personIdStr, 10)
    if (isNaN(personId)) return

    const transform = node.getAttribute('transform')
    if (!transform) return

    // Parse translate(x, y) from transform attribute
    const match = transform.match(/translate\(\s*([\d.-]+)[,\s]+([\d.-]+)\s*\)/)
    if (match) {
      const x = parseFloat(match[1])
      const y = parseFloat(match[2])
      newPositions.set(personId, { x, y })
    }
  })

  nodePositions.value = newPositions
}

// Update positions when svgContainer changes or when entering builder mode
watch(() => props.svgContainer, () => {
  updateNodePositionsFromDOM()
}, { immediate: true })

// Also update when isBuilderMode becomes true
watch(isBuilderMode, (newVal) => {
  if (newVal) {
    // Small delay to ensure DOM is ready
    setTimeout(() => {
      updateNodePositionsFromDOM()
    }, 100)
  }
})

// Set up a MutationObserver to detect when nodes are added/moved
let mutationObserver: MutationObserver | null = null

onMounted(() => {
  updateNodePositionsFromDOM()

  // Observe DOM changes in the SVG container
  if (props.svgContainer) {
    mutationObserver = new MutationObserver(() => {
      updateNodePositionsFromDOM()
    })
    mutationObserver.observe(props.svgContainer, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['transform']
    })
  }
})

onUnmounted(() => {
  if (mutationObserver) {
    mutationObserver.disconnect()
    mutationObserver = null
  }
})

// Track mouse position for targeting line
const mousePos = ref({ x: 0, y: 0 })

// Pan state
const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0 })
const dragThreshold = 5 // pixels to distinguish click from drag
const mouseDownPos = ref({ x: 0, y: 0 })
const hasDragged = ref(false)

// Convert screen coordinates to SVG coordinates
function screenToSvg(screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: (screenX - props.transform.x) / props.transform.k,
    y: (screenY - props.transform.y) / props.transform.k
  }
}

// Handle wheel event for zooming
function handleWheel(event: WheelEvent) {
  event.preventDefault()
  // Pass the actual wheel delta and deltaMode for consistent zoom behavior
  emit('zoom', event.deltaY, event.deltaMode, event.clientX, event.clientY)
}

// Handle mouse down - start potential pan or click
function handleMouseDown(event: MouseEvent) {
  // Only handle left mouse button
  if (event.button !== 0) return

  // Don't start pan if clicking on interactive elements
  const target = event.target as Element
  if (!target.classList.contains('builder-overlay') && !target.classList.contains('overlay-bg')) {
    return
  }

  isPanning.value = true
  hasDragged.value = false
  panStart.value = { x: event.clientX, y: event.clientY }
  mouseDownPos.value = { x: event.clientX, y: event.clientY }
  emit('pan-start')
}

// Handle mouse move - update pan or targeting line
function handleMouseMove(event: MouseEvent) {
  // Handle panning
  if (isPanning.value) {
    const dx = event.clientX - panStart.value.x
    const dy = event.clientY - panStart.value.y

    // Check if we've exceeded drag threshold
    const totalDrag = Math.sqrt(
      Math.pow(event.clientX - mouseDownPos.value.x, 2) +
      Math.pow(event.clientY - mouseDownPos.value.y, 2)
    )
    if (totalDrag > dragThreshold) {
      hasDragged.value = true
    }

    if (hasDragged.value) {
      emit('pan', dx, dy)
      panStart.value = { x: event.clientX, y: event.clientY }
    }
    return
  }

  // Handle targeting line or add preview
  if (isTargetingMode.value || (activeTool.value === 'add' && !pendingNode.value)) {
    const rect = (event.currentTarget as Element).getBoundingClientRect()
    const screenX = event.clientX - rect.left
    const screenY = event.clientY - rect.top
    const svgPos = screenToSvg(screenX, screenY)
    mousePos.value = svgPos
  }
}

// Show add preview when in add mode without a pending node
const showAddPreview = computed(() => {
  return activeTool.value === 'add' && !pendingNode.value && !isPanning.value
})

// Handle mouse up - end pan or trigger click
function handleMouseUp(event: MouseEvent) {
  if (isPanning.value) {
    isPanning.value = false
    emit('pan-end')

    // If we didn't drag, treat it as a click
    if (!hasDragged.value) {
      handleCanvasClick(event)
    }
  }
}

// Handle mouse leave - cancel pan
function handleMouseLeave() {
  if (isPanning.value) {
    isPanning.value = false
    emit('pan-end')
  }
}

// Handle click on the canvas (placing new node)
function handleCanvasClick(event: MouseEvent) {
  // If in targeting mode, cancel it when clicking empty space
  if (isTargetingMode.value) {
    cancelTargeting()
    return
  }

  // Only handle clicks in add mode
  if (activeTool.value !== 'add') return

  const target = event.target as Element
  if (target.classList.contains('builder-overlay') || target.classList.contains('overlay-bg')) {
    const rect = (event.currentTarget as Element)?.getBoundingClientRect() ||
                 (event.target as Element).closest('svg')?.getBoundingClientRect()
    if (!rect) return
    const screenX = event.clientX - rect.left
    const screenY = event.clientY - rect.top
    const svgPos = screenToSvg(screenX, screenY)
    emit('canvas-click', svgPos.x, svgPos.y)
  }
}

// Handle click on a hotspot
function handleHotspotClick(type: 'parent' | 'child' | 'spouse', event: MouseEvent) {
  event.stopPropagation()
  startTargeting(type)
}

// Handle click on a target node (during targeting mode)
function handleTargetClick(personId: number, event: MouseEvent) {
  event.stopPropagation()
  emit('target-click', personId)
}

// Handle click on a node (for select tool)
function handleNodeClick(personId: number, event: MouseEvent) {
  event.stopPropagation()
  if (activeTool.value === 'select' && !isTargetingMode.value) {
    emit('node-click', personId)
  }
}

// Get initials from pending node
const pendingInitials = computed(() => {
  if (!pendingNode.value) return '?'
  const form = pendingNode.value.formData
  const first = form.firstName?.[0] || ''
  const last = form.lastName?.[0] || ''
  if (first || last) return (first + last).toUpperCase()
  return '?'
})

// Get display name from pending node
const pendingDisplayName = computed(() => {
  if (!pendingNode.value) return ''
  const form = pendingNode.value.formData
  return `${form.firstName} ${form.lastName}`.trim()
})

// Get positions of connected target nodes for drawing lines
const connectionLines = computed(() => {
  if (!pendingNode.value) return []

  // Determine source position (editing position or new node position)
  let sourceX = pendingNode.value.x
  let sourceY = pendingNode.value.y

  if (isEditingExisting.value && pendingNode.value.existingPersonId) {
    const editPos = nodePositions.value.get(pendingNode.value.existingPersonId)
    if (editPos) {
      sourceX = editPos.x
      sourceY = editPos.y
    }
  }

  const lines: Array<{
    x1: number
    y1: number
    x2: number
    y2: number
    type: string
  }> = []

  for (const conn of pendingConnections.value) {
    const targetPos = nodePositions.value.get(conn.targetPersonId)
    if (targetPos) {
      lines.push({
        x1: sourceX,
        y1: sourceY,
        x2: targetPos.x,
        y2: targetPos.y,
        type: conn.type
      })
    }
  }

  return lines
})

// Get all person nodes that can be targeted
const targetableNodes = computed(() => {
  if (!isTargetingMode.value) return []

  const nodes: Array<{
    id: number
    x: number
    y: number
    isValid: boolean
    name: string
    initials: string
    picUrl?: string
  }> = []

  // Use positions passed from parent
  for (const [id, pos] of nodePositions.value) {
    const person = allPersons.value.find(p => p.id === id)
    if (!person) continue

    const isValid = validTargetIds.value.includes(id)
    const picUrl = profilePictures.value.get(id)
    nodes.push({
      id,
      x: pos.x,
      y: pos.y,
      isValid,
      name: `${person.firstName} ${person.lastName}`,
      initials: (person.firstName?.[0] || '') + (person.lastName?.[0] || ''),
      picUrl
    })
  }

  return nodes
})

// Get position of the node being edited (for existing person editing)
const editingNodePosition = computed(() => {
  if (!isEditingExisting.value || !pendingNode.value?.existingPersonId) return null
  return nodePositions.value.get(pendingNode.value.existingPersonId) || null
})

// Get the active node position (either editing position or new node position)
const activeNodePosition = computed(() => {
  if (isEditingExisting.value && editingNodePosition.value) {
    return editingNodePosition.value
  }
  if (pendingNode.value) {
    return { x: pendingNode.value.x, y: pendingNode.value.y }
  }
  return null
})

// Get all person nodes for select mode
const selectableNodes = computed(() => {
  if (activeTool.value !== 'select' || isTargetingMode.value) return []

  const nodes: Array<{
    id: number
    x: number
    y: number
    name: string
  }> = []

  for (const [id, pos] of nodePositions.value) {
    const person = allPersons.value.find(p => p.id === id)
    if (!person) continue

    nodes.push({
      id,
      x: pos.x,
      y: pos.y,
      name: `${person.firstName} ${person.lastName}`
    })
  }

  return nodes
})

// Screen position of pending node for floating input
const pendingNodeScreenPos = computed(() => {
  if (!pendingNode.value || isEditingExisting.value) return null
  const x = pendingNode.value.x * props.transform.k + props.transform.x
  const y = pendingNode.value.y * props.transform.k + props.transform.y
  return { x, y }
})

// Get all nodes that can be expanded (show hotspots for adding relatives)
// Only shown when there's no pending node being edited
const expandableNodes = computed(() => {
  // Don't show expansion hotspots if there's already a pending node or in targeting mode
  if (pendingNode.value || isTargetingMode.value) return []

  const nodes: Array<{
    id: number
    x: number
    y: number
    name: string
    gender: 'male' | 'female' | ''
    hotspots: Array<{ type: ConnectionType; x: number; y: number }>
  }> = []

  for (const [id, pos] of nodePositions.value) {
    const person = allPersons.value.find(p => p.id === id)
    if (!person) continue

    const gender = person.gender || ''
    const spouses = getSpouses(id)
    const hasSpouse = spouses.length > 0
    const alreadyHasParents = hasParents(id)

    // Build hotspots list
    const hotspots: Array<{ type: ConnectionType; x: number; y: number }> = []

    // Only show parent hotspot if person doesn't already have parents
    if (!alreadyHasParents) {
      hotspots.push({ type: 'parent', x: 0, y: -60 })
    }

    // Only show individual child hotspot if person has NO spouse
    // (children from marriages are added from the marriage center)
    if (!hasSpouse) {
      hotspots.push({ type: 'child', x: 0, y: 60 })
    }

    // Spouse hotspot logic:
    // - If no spouse: show on default side (men: right, women: left)
    // - If has spouse: show on OPPOSITE side for adding another spouse
    if (!hasSpouse) {
      // Default position based on gender
      const spouseX = gender === 'male' ? 60 : -60
      hotspots.push({ type: 'spouse', x: spouseX, y: 0 })
    } else {
      // Has spouse - show on opposite side for adding another
      const spouseX = gender === 'male' ? -60 : 60  // Opposite of default
      hotspots.push({ type: 'spouse', x: spouseX, y: 0 })
    }

    nodes.push({
      id,
      x: pos.x,
      y: pos.y,
      name: `${person.firstName} ${person.lastName}`,
      gender,
      hotspots
    })
  }

  return nodes
})

// Get marriage positions for adding children to couples
// Shows a child hotspot at the midpoint between spouses
const marriageHotspots = computed(() => {
  if (pendingNode.value || isTargetingMode.value) return []

  const marriages: Array<{
    id: string
    parent1Id: number
    parent2Id: number
    x: number  // Marriage center X
    y: number  // Marriage center Y
  }> = []

  // Track which marriages we've already processed
  const processedPairs = new Set<string>()

  for (const [personId, pos] of nodePositions.value) {
    const person = allPersons.value.find(p => p.id === personId)
    if (!person) continue

    const spouses = getSpouses(personId)
    for (const spouse of spouses) {
      if (!spouse.id) continue

      // Create a unique key for this pair (sorted IDs)
      const pairKey = [personId, spouse.id].sort((a, b) => a - b).join('-')
      if (processedPairs.has(pairKey)) continue
      processedPairs.add(pairKey)

      // Get spouse position
      const spousePos = nodePositions.value.get(spouse.id)
      if (!spousePos) continue

      // Calculate marriage center (midpoint between spouses)
      const centerX = (pos.x + spousePos.x) / 2
      const centerY = (pos.y + spousePos.y) / 2

      marriages.push({
        id: pairKey,
        parent1Id: personId,
        parent2Id: spouse.id,
        x: centerX,
        y: centerY
      })
    }
  }

  return marriages
})

// Handle click on expansion hotspot (add relative to existing node)
function handleExpandHotspotClick(personId: number, connectionType: ConnectionType, nodeX: number, nodeY: number, event: MouseEvent) {
  event.stopPropagation()
  emit('expand-node', personId, connectionType, nodeX, nodeY)
}

// Handle click on marriage child hotspot
function handleMarriageChildClick(parent1Id: number, parent2Id: number, centerX: number, centerY: number, event: MouseEvent) {
  event.stopPropagation()
  emit('add-child-to-marriage', parent1Id, parent2Id, centerX, centerY)
}

// Get hotspot color based on connection type
function getHotspotColor(type: 'parent' | 'child' | 'spouse'): string {
  switch (type) {
    case 'parent': return '#3b82f6' // blue
    case 'child': return '#22c55e'  // green
    case 'spouse': return '#ec4899' // pink
  }
}

// Get hotspot icon
function getHotspotIcon(type: 'parent' | 'child' | 'spouse'): string {
  switch (type) {
    case 'parent': return '↑'
    case 'child': return '↓'
    case 'spouse': return '♥'
  }
}

// Get hotspot tooltip text
function getHotspotTooltip(type: 'parent' | 'child' | 'spouse'): string {
  switch (type) {
    case 'parent': return 'Add Parent'
    case 'child': return 'Add Child'
    case 'spouse': return 'Add Spouse'
  }
}
</script>

<template>
  <svg
    v-if="isBuilderMode"
    class="builder-overlay absolute inset-0 pointer-events-auto"
    :width="svgWidth"
    :height="svgHeight"
    :style="{ cursor: isPanning ? 'grabbing' : (isTargetingMode ? 'crosshair' : (activeTool === 'select' ? 'grab' : 'cell')) }"
    @wheel.prevent="handleWheel"
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseLeave"
  >
    <!-- Background for click detection -->
    <rect
      class="overlay-bg"
      x="0"
      y="0"
      :width="svgWidth"
      :height="svgHeight"
      fill="transparent"
    />

    <!-- Transform group to match tree SVG -->
    <g :transform="`translate(${transform.x}, ${transform.y}) scale(${transform.k})`">
      <!-- Add preview circle (follows mouse in add mode) -->
      <g
        v-if="showAddPreview"
        :transform="`translate(${mousePos.x}, ${mousePos.y})`"
        class="add-preview"
        opacity="0.4"
        pointer-events="none"
      >
        <circle
          r="40"
          fill="var(--graph-node-bg)"
          stroke="var(--accent-bg)"
          stroke-width="2"
          stroke-dasharray="6,4"
        />
        <text
          x="0"
          y="0"
          text-anchor="middle"
          dominant-baseline="middle"
          font-size="24"
          font-weight="300"
          fill="var(--accent-bg)"
          font-family="Inter, system-ui, sans-serif"
        >+</text>
      </g>

      <!-- Connection lines from pending node to connected targets -->
      <g v-if="pendingNode" class="connection-lines">
        <line
          v-for="(line, i) in connectionLines"
          :key="i"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
          :stroke="getHotspotColor(line.type as any)"
          :stroke-width="BUILDER_CONFIG.connectionLineWidth"
          :stroke-dasharray="BUILDER_CONFIG.connectionLineDash"
          fill="none"
        />
      </g>

      <!-- Targeting line (follows mouse) -->
      <line
        v-if="isTargetingMode && activeNodePosition && targetingType"
        :x1="activeNodePosition.x"
        :y1="activeNodePosition.y"
        :x2="mousePos.x"
        :y2="mousePos.y"
        :stroke="getHotspotColor(targetingType)"
        :stroke-width="BUILDER_CONFIG.connectionLineWidth"
        stroke-dasharray="4,4"
        fill="none"
        class="targeting-line"
      />

      <!-- Target node highlights during targeting mode -->
      <g v-if="isTargetingMode" class="target-highlights">
        <g
          v-for="node in targetableNodes"
          :key="node.id"
          :transform="`translate(${node.x}, ${node.y})`"
          :opacity="node.isValid ? BUILDER_CONFIG.targetHighlightOpacity : BUILDER_CONFIG.targetDimOpacity"
          :style="{ cursor: node.isValid ? 'pointer' : 'not-allowed' }"
          @click="node.isValid ? handleTargetClick(node.id, $event) : null"
        >
          <!-- Highlight ring for valid targets -->
          <circle
            v-if="node.isValid"
            r="50"
            :fill="getHotspotColor(targetingType!) + '20'"
            :stroke="getHotspotColor(targetingType!)"
            stroke-width="3"
            class="target-ring"
          />
        </g>
      </g>

      <!-- Selectable node overlays for select mode -->
      <g v-if="activeTool === 'select' && !isTargetingMode && !pendingNode" class="selectable-nodes">
        <g
          v-for="node in selectableNodes"
          :key="node.id"
          :transform="`translate(${node.x}, ${node.y})`"
          class="selectable-node"
          style="cursor: pointer"
          @click="handleNodeClick(node.id, $event)"
        >
          <!-- Invisible hit area -->
          <circle
            r="45"
            fill="transparent"
            class="hit-area"
          />
          <!-- Hover ring (shows on hover via CSS) -->
          <circle
            r="45"
            fill="transparent"
            stroke="var(--accent-bg)"
            stroke-width="2"
            class="hover-ring"
            opacity="0"
          />
        </g>
      </g>

      <!-- Expansion hotspots on all existing nodes (shown when no pending node) -->
      <g v-if="expandableNodes.length > 0" class="expansion-hotspots">
        <g
          v-for="node in expandableNodes"
          :key="`expand-${node.id}`"
          :transform="`translate(${node.x}, ${node.y})`"
          class="node-expansion"
        >
          <!-- Hotspots for adding relatives -->
          <g
            v-for="hotspot in node.hotspots"
            :key="`${node.id}-${hotspot.type}`"
            :transform="`translate(${hotspot.x}, ${hotspot.y})`"
            class="expansion-hotspot"
            style="cursor: pointer"
            @click="handleExpandHotspotClick(node.id, hotspot.type, node.x, node.y, $event)"
          >
            <title>{{ getHotspotTooltip(hotspot.type) }}</title>
            <!-- Hotspot circle -->
            <circle
              :r="BUILDER_CONFIG.hotspotRadius"
              :fill="getHotspotColor(hotspot.type)"
              stroke="white"
              stroke-width="2"
              class="expansion-hotspot-circle"
              opacity="0.35"
            />
            <!-- Hotspot icon -->
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="12"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
              class="expansion-hotspot-icon"
              opacity="0.6"
            >
              {{ getHotspotIcon(hotspot.type) }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="8"
              y="-6"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="10"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
              class="expansion-hotspot-plus"
              opacity="0.8"
            >+</text>
          </g>
        </g>
      </g>

      <!-- Marriage child hotspots (add child to couple) -->
      <g v-if="marriageHotspots.length > 0" class="marriage-hotspots">
        <g
          v-for="marriage in marriageHotspots"
          :key="`marriage-${marriage.id}`"
          :transform="`translate(${marriage.x}, ${marriage.y})`"
          class="marriage-child-hotspot"
        >
          <!-- Child hotspot below marriage center -->
          <g
            :transform="`translate(0, 30)`"
            class="expansion-hotspot"
            style="cursor: pointer"
            @click="handleMarriageChildClick(marriage.parent1Id, marriage.parent2Id, marriage.x, marriage.y, $event)"
          >
            <title>{{ getHotspotTooltip('child') }}</title>
            <circle
              :r="BUILDER_CONFIG.hotspotRadius"
              :fill="getHotspotColor('child')"
              stroke="white"
              stroke-width="2"
              class="expansion-hotspot-circle"
              opacity="0.35"
            />
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="12"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
              class="expansion-hotspot-icon"
              opacity="0.6"
            >
              {{ getHotspotIcon('child') }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="8"
              y="-6"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="10"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
              class="expansion-hotspot-plus"
              opacity="0.8"
            >+</text>
          </g>
        </g>
      </g>

      <!-- Selection indicator for EDITING existing node -->
      <g
        v-if="pendingNode && isEditingExisting && editingNodePosition"
        :transform="`translate(${editingNodePosition.x}, ${editingNodePosition.y})`"
        class="editing-indicator"
      >
        <!-- Pulsing selection ring -->
        <circle
          r="48"
          fill="none"
          stroke="var(--accent-bg)"
          stroke-width="3"
          class="pulse-ring"
        />

        <!-- Hotspots for adding connections to existing person -->
        <g v-if="canShowHotspots && !isTargetingMode" class="hotspots">
          <g
            v-for="hotspot in HOTSPOT_POSITIONS"
            :key="hotspot.type"
            :transform="`translate(${hotspot.x}, ${hotspot.y})`"
            class="hotspot"
            style="cursor: pointer"
            @click="handleHotspotClick(hotspot.type, $event)"
          >
            <title>{{ getHotspotTooltip(hotspot.type) }}</title>
            <!-- Hotspot circle -->
            <circle
              :r="BUILDER_CONFIG.hotspotRadius"
              :fill="getHotspotColor(hotspot.type)"
              stroke="white"
              stroke-width="2"
              class="hotspot-circle"
            />
            <!-- Hotspot icon -->
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="12"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >
              {{ getHotspotIcon(hotspot.type) }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="8"
              y="-6"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="10"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >+</text>
          </g>
        </g>

        <!-- Active hotspot indicator during targeting -->
        <g v-if="isTargetingMode && targetingType" class="active-hotspot">
          <g
            v-for="hotspot in HOTSPOT_POSITIONS.filter(h => h.type === targetingType)"
            :key="hotspot.type"
            :transform="`translate(${hotspot.x}, ${hotspot.y})`"
          >
            <title>{{ getHotspotTooltip(hotspot.type) }}</title>
            <circle
              :r="BUILDER_CONFIG.hotspotRadius * BUILDER_CONFIG.hotspotActiveScale"
              :fill="getHotspotColor(hotspot.type)"
              stroke="white"
              stroke-width="3"
              class="active-hotspot-circle"
            />
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="14"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >
              {{ getHotspotIcon(hotspot.type) }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="10"
              y="-8"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="11"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >+</text>
          </g>
        </g>
      </g>

      <!-- Pending node (ghost/dashed styling) - only for NEW nodes, not when editing existing -->
      <g
        v-if="pendingNode && !isEditingExisting"
        :transform="`translate(${pendingNode.x}, ${pendingNode.y})`"
        class="pending-node"
        :opacity="BUILDER_CONFIG.pendingNodeOpacity"
      >
        <!-- Pulsing background -->
        <circle
          r="44"
          fill="none"
          stroke="var(--accent-bg)"
          stroke-width="2"
          class="pulse-ring"
        />

        <!-- Main circle (dashed border) -->
        <circle
          r="40"
          fill="var(--graph-node-bg)"
          stroke="var(--text-primary)"
          stroke-width="2"
          stroke-dasharray="4,4"
        />

        <!-- Initials or question mark -->
        <text
          x="0"
          y="0"
          text-anchor="middle"
          dominant-baseline="middle"
          font-size="20"
          font-weight="500"
          font-family="Inter, system-ui, sans-serif"
          fill="var(--text-primary)"
        >
          {{ pendingInitials }}
        </text>

        <!-- Name below circle -->
        <text
          v-if="pendingDisplayName"
          x="0"
          y="60"
          text-anchor="middle"
          dominant-baseline="middle"
          font-size="12"
          font-family="Inter, system-ui, sans-serif"
          fill="var(--text-secondary)"
        >
          {{ pendingDisplayName }}
        </text>

        <!-- Hotspots (only shown after basic info is entered) -->
        <g v-if="canShowHotspots && !isTargetingMode" class="hotspots">
          <g
            v-for="hotspot in HOTSPOT_POSITIONS"
            :key="hotspot.type"
            :transform="`translate(${hotspot.x}, ${hotspot.y})`"
            class="hotspot"
            style="cursor: pointer"
            @click="handleHotspotClick(hotspot.type, $event)"
          >
            <title>{{ getHotspotTooltip(hotspot.type) }}</title>
            <!-- Hotspot circle -->
            <circle
              :r="BUILDER_CONFIG.hotspotRadius"
              :fill="getHotspotColor(hotspot.type)"
              stroke="white"
              stroke-width="2"
              class="hotspot-circle"
            />
            <!-- Hotspot icon -->
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="12"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >
              {{ getHotspotIcon(hotspot.type) }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="8"
              y="-6"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="10"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >+</text>
          </g>
        </g>

        <!-- Active hotspot indicator during targeting -->
        <g v-if="isTargetingMode && targetingType" class="active-hotspot">
          <g
            v-for="hotspot in HOTSPOT_POSITIONS.filter(h => h.type === targetingType)"
            :key="hotspot.type"
            :transform="`translate(${hotspot.x}, ${hotspot.y})`"
          >
            <title>{{ getHotspotTooltip(hotspot.type) }}</title>
            <circle
              :r="BUILDER_CONFIG.hotspotRadius * BUILDER_CONFIG.hotspotActiveScale"
              :fill="getHotspotColor(hotspot.type)"
              stroke="white"
              stroke-width="3"
              class="active-hotspot-circle"
            />
            <text
              x="0"
              y="1"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="14"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >
              {{ getHotspotIcon(hotspot.type) }}
            </text>
            <!-- Small plus indicator -->
            <text
              x="10"
              y="-8"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="11"
              font-weight="bold"
              fill="white"
              font-family="Inter, system-ui, sans-serif"
            >+</text>
          </g>
        </g>
      </g>
    </g>
  </svg>

  <!-- Floating quick name input next to pending node -->
  <div
    v-if="pendingNode && !isEditingExisting && pendingNodeScreenPos && showQuickInput"
    class="quick-name-input"
    :style="{
      left: `${pendingNodeScreenPos.x + 60}px`,
      top: `${pendingNodeScreenPos.y - 16}px`
    }"
  >
    <input
      ref="quickNameInputEl"
      v-model="quickNameInput"
      @keydown.enter="handleQuickNameSubmit"
      type="text"
      placeholder="Ime Prezime"
      :disabled="isParsingName"
      class="quick-name-field"
    />
    <div v-if="isParsingName" class="parsing-indicator">
      <svg class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity="0.25"/>
        <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      </svg>
    </div>
  </div>

  <!-- Quick confirmation form -->
  <QuickPersonForm
    :visible="showQuickForm"
    :first-name="parsedNameData?.firstName || ''"
    :last-name="parsedNameData?.lastName || ''"
    :gender="parsedNameData?.gender || null"
    :family-name="parsedNameData?.lastName || ''"
    @confirm="handleQuickFormConfirm"
    @cancel="handleQuickFormCancel"
  />
</template>

<style scoped>
.builder-overlay {
  z-index: 100;
}

.pulse-ring {
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% {
    transform: scale(1);
    opacity: 0.5;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.8;
  }
}

.hotspot-circle {
  transition: transform 0.15s ease-out;
}

.hotspot:hover .hotspot-circle {
  transform: scale(1.15);
}

.target-ring {
  animation: target-pulse 1s ease-in-out infinite;
}

@keyframes target-pulse {
  0%, 100% {
    opacity: 0.8;
  }
  50% {
    opacity: 1;
  }
}

.targeting-line {
  animation: dash 0.5s linear infinite;
}

@keyframes dash {
  to {
    stroke-dashoffset: -8;
  }
}

.active-hotspot-circle {
  animation: active-glow 1s ease-in-out infinite;
}

@keyframes active-glow {
  0%, 100% {
    filter: drop-shadow(0 0 4px currentColor);
  }
  50% {
    filter: drop-shadow(0 0 8px currentColor);
  }
}

.selectable-node:hover .hover-ring {
  opacity: 1 !important;
}

/* Expansion hotspots on existing nodes */
.expansion-hotspot-circle,
.expansion-hotspot-icon {
  transition: all 0.15s ease-out;
}

.expansion-hotspot:hover .expansion-hotspot-circle {
  transform: scale(1.2);
  opacity: 1 !important;
  filter: drop-shadow(0 0 6px currentColor);
}

.expansion-hotspot:hover .expansion-hotspot-icon {
  opacity: 1 !important;
}

/* Quick name input floating next to node */
.quick-name-input {
  position: absolute;
  z-index: 200;
  display: flex;
  align-items: center;
  gap: 6px;
}

.quick-name-field {
  width: 160px;
  padding: 6px 10px;
  font-size: 13px;
  border: 2px solid var(--accent-bg);
  border-radius: 8px;
  background: var(--bg-primary);
  color: var(--text-primary);
  outline: none;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.quick-name-field::placeholder {
  color: var(--text-muted);
  opacity: 0.6;
}

.quick-name-field:focus {
  border-color: var(--accent-bg);
  box-shadow: 0 0 0 3px rgba(var(--accent-bg-rgb, 99, 102, 241), 0.2), 0 4px 12px rgba(0, 0, 0, 0.3);
}

.quick-name-field:disabled {
  opacity: 0.6;
}

.parsing-indicator {
  color: var(--accent-bg);
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
