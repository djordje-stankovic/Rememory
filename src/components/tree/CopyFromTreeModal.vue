<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import type { Person, Relationship } from '../../types'
import { getDisplayName } from '../../types'
import { personRepository } from '../../db/repositories/PersonRepository'
import { relationshipRepository } from '../../db/repositories/RelationshipRepository'

const props = defineProps<{
  show: boolean
  sourcePerson: Person | null
  targetFamilyId?: number
}>()

const emit = defineEmits<{
  'close': []
  'copy': [persons: Person[], relationships: Relationship[]]
}>()

// State
const isLoading = ref(false)
const treePersons = ref<Person[]>([])
const treeRelationships = ref<Relationship[]>([])
const selectedIds = ref<Set<number>>(new Set())
const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)

// Node positions for rendering
interface NodePosition {
  person: Person
  x: number
  y: number
  generation: number
}

const nodePositions = ref<NodePosition[]>([])
const hoveredId = ref<number | null>(null)

// Spouse pairs for drawing
const spousePairsData = ref<[number, number][]>([])

// Constants
const CARD_WIDTH = 160
const CARD_HEIGHT = 56
const CARD_RADIUS = 10
const SPOUSE_GAP = 12
const GENDER_STRIPE_WIDTH = 6
const UNIT_GAP = 40
const NODE_SPACING_Y = 130
const CANVAS_PADDING = 80
const GEN_LABEL_WIDTH = 90

// --- Helpers ---

function isDarkMode(): boolean {
  return document.documentElement.classList.contains('dark')
}

function getColors() {
  const dark = isDarkMode()
  return {
    canvasBg: dark ? '#1e293b' : '#f8fafc',
    cardFill: dark ? '#334155' : '#ffffff',
    cardBorder: dark ? '#475569' : '#94a3b8',
    cardBorderDisabled: dark ? '#334155' : '#e2e8f0',
    cardFillDisabled: dark ? '#1e293b' : '#f1f5f9',
    textPrimary: dark ? '#f1f5f9' : '#1e293b',
    textDisabled: dark ? '#475569' : '#cbd5e1',
    lineColor: dark ? '#475569' : '#cbd5e1',
    lineSelected: '#10b981',
    selectedBorder: '#10b981',
    selectedFill: dark ? '#064e3b' : '#ecfdf5',
    sourceFill: dark ? '#064e3b' : '#dcfce7',
    sourceBorder: '#10b981',
    hoverBorder: '#3b82f6',
    hoverFill: dark ? '#1e3a5f' : '#eff6ff',
    genderMale: '#3b82f6',
    genderFemale: '#ec4899',
    genderUnknown: dark ? '#64748b' : '#94a3b8',
    spouseLine: dark ? '#6b7280' : '#9ca3af',
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 0) {
    t = t.slice(0, -1)
    if (ctx.measureText(t + '…').width <= maxWidth) return t + '…'
  }
  return '…'
}

// Load the source person's connected family tree (limited depth for clarity)
async function loadSourceTree() {
  console.log('loadSourceTree called, sourcePerson:', props.sourcePerson?.firstName, props.sourcePerson?.lastName)
  if (!props.sourcePerson?.id) {
    console.log('No source person, returning')
    return
  }

  isLoading.value = true
  selectedIds.value = new Set()

  try {
    // BFS with LIMITED DEPTH (3 levels) to show grandparents/grandchildren
    const MAX_DEPTH = 3
    const visited = new Set<number>()
    const toVisit: { id: number; depth: number }[] = [{ id: props.sourcePerson.id, depth: 0 }]
    const persons: Person[] = []
    const relationships: Relationship[] = []
    const personDepths = new Map<number, number>()

    while (toVisit.length > 0) {
      const { id: personId, depth } = toVisit.shift()!
      if (visited.has(personId)) continue
      visited.add(personId)
      personDepths.set(personId, depth)

      const person = await personRepository.getById(personId)
      if (person) {
        persons.push(person)
      }

      // Only continue BFS if within depth limit
      if (depth < MAX_DEPTH) {
        const rels = await relationshipRepository.getByPersonId(personId)
        for (const rel of rels) {
          if (!relationships.find(r => r.id === rel.id)) {
            relationships.push(rel)
          }
          const otherId = rel.personId1 === personId ? rel.personId2 : rel.personId1
          if (!visited.has(otherId)) {
            toVisit.push({ id: otherId, depth: depth + 1 })
          }
        }
      }
    }

    // Filter relationships to only include those between loaded persons
    const personIds = new Set(persons.map(p => p.id))
    const filteredRels = relationships.filter(r =>
      personIds.has(r.personId1) && personIds.has(r.personId2)
    )

    treePersons.value = persons
    treeRelationships.value = filteredRels
    console.log('Loaded tree:', persons.length, 'persons,', filteredRels.length, 'relationships')

    // Auto-select the source person
    selectedIds.value.add(props.sourcePerson.id)

  } catch (error) {
    console.error('Failed to load source tree:', error)
  } finally {
    isLoading.value = false
    await nextTick()
    await nextTick()
    calculatePositions()
    drawTree()

    // Auto-scroll to center the source person's card
    await nextTick()
    const sourcePos = nodePositions.value.find(p => p.person.id === props.sourcePerson?.id)
    if (sourcePos && containerRef.value) {
      const container = containerRef.value
      const scrollLeft = sourcePos.x + CARD_WIDTH / 2 - container.clientWidth / 2
      const scrollTop = sourcePos.y + CARD_HEIGHT / 2 - container.clientHeight / 2
      container.scrollTo({
        left: Math.max(0, scrollLeft),
        top: Math.max(0, scrollTop),
        behavior: 'smooth'
      })
    }
  }
}

// Get relationship type between two persons
function getRelationType(personId: number, otherId: number): string | null {
  const rel = treeRelationships.value.find(r =>
    (r.personId1 === personId && r.personId2 === otherId) ||
    (r.personId1 === otherId && r.personId2 === personId)
  )
  if (!rel) return null

  if (rel.type === 'spouse') return 'spouse'
  if (rel.type === 'child') {
    return rel.personId1 === personId ? 'child' : 'parent'
  }
  if (rel.type === 'parent') {
    return rel.personId1 === personId ? 'parent' : 'child'
  }
  return rel.type
}

// Get connected persons for a person
function getConnectedPersons(personId: number): { person: Person, relationType: string }[] {
  const connected: { person: Person, relationType: string }[] = []

  for (const rel of treeRelationships.value) {
    let otherId: number | null = null
    if (rel.personId1 === personId) otherId = rel.personId2
    else if (rel.personId2 === personId) otherId = rel.personId1

    if (otherId) {
      const person = treePersons.value.find(p => p.id === otherId)
      const relType = getRelationType(personId, otherId)
      if (person && relType) {
        connected.push({ person, relationType: relType })
      }
    }
  }

  return connected
}

// Calculate node positions - cards with spouse pairing and proper hierarchy
function calculatePositions() {
  if (!props.sourcePerson?.id) return

  const positions: NodePosition[] = []
  const personGenerations = new Map<number, number>()

  // BFS from source person to assign generations
  // NOTE: getRelationType(id, otherId) returns what `id` IS to `otherId`
  // So 'parent' means id is parent of otherId → otherId is child → below → gen + 1
  // And 'child' means id is child of otherId → otherId is parent → above → gen - 1
  personGenerations.set(props.sourcePerson.id, 0)
  const toProcess = [{ id: props.sourcePerson.id, gen: 0 }]
  const processed = new Set<number>()

  while (toProcess.length > 0) {
    const { id, gen } = toProcess.shift()!
    if (processed.has(id)) continue
    processed.add(id)

    const connected = getConnectedPersons(id)
    for (const { person, relationType } of connected) {
      if (!person.id || processed.has(person.id)) continue

      let newGen = gen
      if (relationType === 'parent') newGen = gen + 1  // I am parent → connected is child → below
      else if (relationType === 'child') newGen = gen - 1  // I am child → connected is parent → above

      if (!personGenerations.has(person.id)) {
        personGenerations.set(person.id, newGen)
        toProcess.push({ id: person.id, gen: newGen })
      }
    }
  }

  // Build spouse pairs (only if in same generation)
  const spousePairs: [number, number][] = []
  const pairedPersons = new Set<number>()
  for (const rel of treeRelationships.value) {
    if (rel.type === 'spouse' && !pairedPersons.has(rel.personId1) && !pairedPersons.has(rel.personId2)) {
      const gen1 = personGenerations.get(rel.personId1)
      const gen2 = personGenerations.get(rel.personId2)
      if (gen1 !== undefined && gen2 !== undefined && gen1 === gen2) {
        spousePairs.push([rel.personId1, rel.personId2])
        pairedPersons.add(rel.personId1)
        pairedPersons.add(rel.personId2)
      }
    }
  }
  spousePairsData.value = spousePairs

  // Group person IDs by generation
  const genGroups = new Map<number, number[]>()
  for (const person of treePersons.value) {
    if (!person.id) continue
    const gen = personGenerations.get(person.id) ?? 0
    if (!genGroups.has(gen)) genGroups.set(gen, [])
    genGroups.get(gen)!.push(person.id)
  }

  const sortedGens = Array.from(genGroups.keys()).sort((a, b) => a - b)

  // Handle edge case: only one person
  if (sortedGens.length === 0 || treePersons.value.length === 0) {
    const sp = treePersons.value.find(p => p.id === props.sourcePerson?.id)
    if (sp) {
      positions.push({ person: sp, x: 300, y: CANVAS_PADDING, generation: 0 })
    }
    nodePositions.value = positions
    return
  }

  // Build family units per generation
  interface FamilyUnit {
    personIds: number[]
    width: number
  }

  const genUnits = new Map<number, FamilyUnit[]>()
  for (const gen of sortedGens) {
    const pids = genGroups.get(gen)!
    const units: FamilyUnit[] = []
    const placed = new Set<number>()

    // Couple units first
    for (const [p1, p2] of spousePairs) {
      if (personGenerations.get(p1) !== gen) continue
      units.push({ personIds: [p1, p2], width: CARD_WIDTH * 2 + SPOUSE_GAP })
      placed.add(p1)
      placed.add(p2)
    }

    // Single units
    for (const pid of pids) {
      if (!placed.has(pid)) {
        units.push({ personIds: [pid], width: CARD_WIDTH })
      }
    }

    // Sort: source person's unit first
    units.sort((a, b) => {
      const aSource = a.personIds.includes(props.sourcePerson?.id ?? -1)
      const bSource = b.personIds.includes(props.sourcePerson?.id ?? -1)
      if (aSource && !bSource) return -1
      if (!aSource && bSource) return 1
      return 0
    })

    genUnits.set(gen, units)
  }

  // Position units top-down, sorting by parent position for alignment
  const personPosMap = new Map<number, { x: number, y: number }>()
  const minGen = Math.min(...sortedGens)

  // Helper to find average parent X for a set of person IDs
  function getAvgParentX(personIds: number[]): number | null {
    let sum = 0, count = 0
    for (const pid of personIds) {
      for (const rel of treeRelationships.value) {
        let parentId: number | null = null
        if (rel.type === 'child' && rel.personId1 === pid) parentId = rel.personId2
        else if (rel.type === 'parent' && rel.personId2 === pid) parentId = rel.personId1
        if (parentId !== null) {
          const pp = personPosMap.get(parentId)
          if (pp) { sum += pp.x + CARD_WIDTH / 2; count++ }
        }
      }
    }
    return count > 0 ? sum / count : null
  }

  // Calculate max row width first for canvas sizing
  let maxRowWidth = 0
  for (const [, units] of genUnits) {
    const rw = units.reduce((s, u) => s + u.width, 0) + Math.max(0, units.length - 1) * UNIT_GAP
    maxRowWidth = Math.max(maxRowWidth, rw)
  }

  // Add GEN_LABEL_WIDTH for left-side generation labels
  const contentWidth = maxRowWidth + CANVAS_PADDING * 2
  const canvasWidth = Math.max(700, contentWidth + GEN_LABEL_WIDTH)
  const canvasHeight = Math.max(350, sortedGens.length * NODE_SPACING_Y + CANVAS_PADDING * 2)

  for (let gi = 0; gi < sortedGens.length; gi++) {
    const gen = sortedGens[gi]
    const units = genUnits.get(gen)!

    // Sort by parent position (after first generation)
    if (gi > 0) {
      units.sort((a, b) => {
        const ax = getAvgParentX(a.personIds)
        const bx = getAvgParentX(b.personIds)
        if (ax !== null && bx !== null) return ax - bx
        if (ax !== null) return -1
        if (bx !== null) return 1
        // Keep source person's unit first among unsorted
        const aSource = a.personIds.includes(props.sourcePerson?.id ?? -1)
        const bSource = b.personIds.includes(props.sourcePerson?.id ?? -1)
        if (aSource && !bSource) return -1
        if (!aSource && bSource) return 1
        return 0
      })
    }

    const rowWidth = units.reduce((s, u) => s + u.width, 0) + Math.max(0, units.length - 1) * UNIT_GAP
    // Offset by GEN_LABEL_WIDTH so labels have space on the left
    let curX = GEN_LABEL_WIDTH + (canvasWidth - GEN_LABEL_WIDTH - rowWidth) / 2
    const rowY = (gen - minGen) * NODE_SPACING_Y + CANVAS_PADDING

    for (const unit of units) {
      if (unit.personIds.length === 2) {
        personPosMap.set(unit.personIds[0], { x: curX, y: rowY })
        personPosMap.set(unit.personIds[1], { x: curX + CARD_WIDTH + SPOUSE_GAP, y: rowY })
      } else {
        personPosMap.set(unit.personIds[0], { x: curX, y: rowY })
      }
      curX += unit.width + UNIT_GAP
    }
  }

  // Build positions array
  for (const person of treePersons.value) {
    if (!person.id) continue
    const pos = personPosMap.get(person.id)
    if (pos) {
      positions.push({ person, x: pos.x, y: pos.y, generation: personGenerations.get(person.id) ?? 0 })
    }
  }

  nodePositions.value = positions

  // Set canvas size
  if (canvasRef.value) {
    const dpr = window.devicePixelRatio || 1
    canvasRef.value.width = canvasWidth * dpr
    canvasRef.value.height = canvasHeight * dpr
    canvasRef.value.style.width = `${canvasWidth}px`
    canvasRef.value.style.height = `${canvasHeight}px`
    const ctx = canvasRef.value.getContext('2d')
    if (ctx) ctx.scale(dpr, dpr)
  }
}

// Draw the tree on canvas
function drawTree() {
  const canvas = canvasRef.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const dpr = window.devicePixelRatio || 1
  const width = canvas.width / dpr
  const height = canvas.height / dpr
  const colors = getColors()

  // Build position lookup
  const posMap = new Map<number, NodePosition>()
  for (const pos of nodePositions.value) {
    if (pos.person.id) posMap.set(pos.person.id, pos)
  }

  // Generation label helper
  function getGenLabel(gen: number): string {
    switch (gen) {
      case -3: return 'Pra-pradedovi'
      case -2: return 'Pradedovi'
      case -1: return 'Roditelji'
      case 0: return 'Ista gen.'
      case 1: return 'Deca'
      case 2: return 'Unuci'
      case 3: return 'Praunuci'
      default: return gen < 0 ? `↑ ${Math.abs(gen)}` : `↓ ${gen}`
    }
  }

  // Phase 1: Background
  ctx.fillStyle = colors.canvasBg
  ctx.fillRect(0, 0, width, height)

  // Phase 1b: Generation labels and horizontal dividers
  const drawnGens = new Set<number>()
  for (const pos of nodePositions.value) {
    if (drawnGens.has(pos.generation)) continue
    drawnGens.add(pos.generation)

    const rowY = pos.y
    const centerY = rowY + CARD_HEIGHT / 2

    // Subtle horizontal divider across full width
    ctx.strokeStyle = isDarkMode() ? 'rgba(71, 85, 105, 0.3)' : 'rgba(203, 213, 225, 0.4)'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(GEN_LABEL_WIDTH - 5, centerY)
    ctx.lineTo(width, centerY)
    ctx.stroke()
    ctx.setLineDash([])

    // Generation label on the left
    ctx.save()
    ctx.font = 'bold 10px system-ui'
    ctx.fillStyle = isDarkMode() ? '#64748b' : '#94a3b8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Small pill background for label
    const label = getGenLabel(pos.generation)
    const labelMetrics = ctx.measureText(label)
    const pillW = labelMetrics.width + 14
    const pillH = 20
    const pillX = (GEN_LABEL_WIDTH - 10) / 2 - pillW / 2
    const pillY = centerY - pillH / 2

    roundRect(ctx, pillX, pillY, pillW, pillH, 10)
    ctx.fillStyle = isDarkMode() ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.7)'
    ctx.fill()

    ctx.fillStyle = isDarkMode() ? '#94a3b8' : '#64748b'
    ctx.font = 'bold 10px system-ui'
    ctx.fillText(label, (GEN_LABEL_WIDTH - 10) / 2, centerY)
    ctx.restore()
  }

  // Phase 2: Spouse connections (horizontal line between paired cards)
  for (const [p1, p2] of spousePairsData.value) {
    const pos1 = posMap.get(p1)
    const pos2 = posMap.get(p2)
    if (!pos1 || !pos2) continue

    const bothSelected = selectedIds.value.has(p1) && selectedIds.value.has(p2)
    ctx.strokeStyle = bothSelected ? colors.lineSelected : colors.spouseLine
    ctx.lineWidth = bothSelected ? 3 : 2

    const leftPos = pos1.x < pos2.x ? pos1 : pos2
    const rightPos = pos1.x < pos2.x ? pos2 : pos1
    const lineY = leftPos.y + CARD_HEIGHT / 2

    ctx.beginPath()
    ctx.moveTo(leftPos.x + CARD_WIDTH, lineY)
    ctx.lineTo(rightPos.x, lineY)
    ctx.stroke()

    // Small dot in the middle of spouse connector
    const midX = (leftPos.x + CARD_WIDTH + rightPos.x) / 2
    ctx.beginPath()
    ctx.arc(midX, lineY, 3, 0, Math.PI * 2)
    ctx.fillStyle = bothSelected ? colors.lineSelected : colors.spouseLine
    ctx.fill()
  }

  // Phase 3: Parent-child connections (orthogonal L-shaped lines)
  for (const rel of treeRelationships.value) {
    if (rel.type === 'spouse') continue

    let parentId: number, childId: number
    if (rel.type === 'child') {
      childId = rel.personId1
      parentId = rel.personId2
    } else if (rel.type === 'parent') {
      parentId = rel.personId1
      childId = rel.personId2
    } else {
      continue
    }

    const parentPos = posMap.get(parentId)
    const childPos = posMap.get(childId)
    if (!parentPos || !childPos) continue

    const bothSelected = selectedIds.value.has(parentId) && selectedIds.value.has(childId)
    ctx.strokeStyle = bothSelected ? colors.lineSelected : colors.lineColor
    ctx.lineWidth = bothSelected ? 2.5 : 1.5

    // Find couple center if parent is in a spouse pair
    let parentCX = parentPos.x + CARD_WIDTH / 2
    const pair = spousePairsData.value.find(([a, b]) => a === parentId || b === parentId)
    if (pair) {
      const spouseId = pair[0] === parentId ? pair[1] : pair[0]
      const spousePos = posMap.get(spouseId)
      if (spousePos) {
        const leftX = Math.min(parentPos.x, spousePos.x)
        const rightX = Math.max(parentPos.x, spousePos.x) + CARD_WIDTH
        parentCX = (leftX + rightX) / 2
      }
    }

    const parentBottom = parentPos.y + CARD_HEIGHT
    const childCX = childPos.x + CARD_WIDTH / 2
    const childTop = childPos.y
    const midY = (parentBottom + childTop) / 2

    ctx.beginPath()
    ctx.moveTo(parentCX, parentBottom)
    ctx.lineTo(parentCX, midY)
    ctx.lineTo(childCX, midY)
    ctx.lineTo(childCX, childTop)
    ctx.stroke()
  }

  // Phase 4: Draw cards
  for (const pos of nodePositions.value) {
    const { person, x, y } = pos
    if (!person.id) continue

    const isSelected = selectedIds.value.has(person.id)
    const isSource = person.id === props.sourcePerson?.id
    const isHovered = hoveredId.value === person.id
    const selectable = canSelect(person.id)

    // Determine card colors and border style
    let fillColor: string, borderColor: string, textColor: string, textSecondary: string
    let useDashedBorder = false
    if (isSource) {
      fillColor = colors.sourceFill
      borderColor = colors.sourceBorder
      textColor = colors.textPrimary
      textSecondary = isDarkMode() ? '#6ee7b7' : '#059669'
    } else if (isSelected) {
      fillColor = colors.selectedFill
      borderColor = colors.selectedBorder
      textColor = colors.textPrimary
      textSecondary = isDarkMode() ? '#94a3b8' : '#64748b'
    } else if (isHovered && selectable) {
      fillColor = colors.hoverFill
      borderColor = colors.hoverBorder
      textColor = colors.textPrimary
      textSecondary = isDarkMode() ? '#94a3b8' : '#64748b'
    } else if (selectable) {
      fillColor = colors.cardFill
      borderColor = colors.cardBorder
      textColor = colors.textPrimary
      textSecondary = isDarkMode() ? '#94a3b8' : '#64748b'
    } else {
      fillColor = colors.cardFillDisabled
      borderColor = colors.cardBorderDisabled
      textColor = colors.textDisabled
      textSecondary = colors.textDisabled
      useDashedBorder = true
    }

    // Source person glow
    if (isSource) {
      ctx.save()
      ctx.shadowColor = 'rgba(16, 185, 129, 0.5)'
      ctx.shadowBlur = 16
      roundRect(ctx, x - 3, y - 3, CARD_WIDTH + 6, CARD_HEIGHT + 6, CARD_RADIUS + 3)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.08)'
      ctx.fill()
      ctx.restore()
    }

    // Card body
    if (useDashedBorder) {
      ctx.setLineDash([4, 3])
    }
    roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, CARD_RADIUS)
    ctx.fillStyle = fillColor
    ctx.fill()
    ctx.strokeStyle = borderColor
    ctx.lineWidth = isSource ? 3 : (isSelected ? 2.5 : 1.5)
    ctx.stroke()
    if (useDashedBorder) {
      ctx.setLineDash([])
    }

    // Gender stripe on left edge
    const genderColor = person.gender === 'male' ? colors.genderMale :
                        person.gender === 'female' ? colors.genderFemale : colors.genderUnknown
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x + CARD_RADIUS, y)
    ctx.arcTo(x, y, x, y + CARD_RADIUS, CARD_RADIUS)
    ctx.lineTo(x, y + CARD_HEIGHT - CARD_RADIUS)
    ctx.arcTo(x, y + CARD_HEIGHT, x + CARD_RADIUS, y + CARD_HEIGHT, CARD_RADIUS)
    ctx.lineTo(x + GENDER_STRIPE_WIDTH, y + CARD_HEIGHT)
    ctx.lineTo(x + GENDER_STRIPE_WIDTH, y)
    ctx.closePath()
    ctx.fillStyle = useDashedBorder ? (isDarkMode() ? '#334155' : '#cbd5e1') : genderColor
    ctx.fill()
    ctx.restore()

    // Two-line text: First name (bold) + Last name
    const textX = x + GENDER_STRIPE_WIDTH + 10
    const maxTextW = CARD_WIDTH - GENDER_STRIPE_WIDTH - 18

    // First name - bold
    ctx.font = isSource ? 'bold 14px system-ui' : 'bold 12px system-ui'
    const firstName = truncateText(ctx, person.firstName || '?', maxTextW)
    ctx.fillStyle = textColor
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(firstName, textX, y + CARD_HEIGHT / 2 - 8)

    // Last name - lighter
    ctx.font = isSource ? '12px system-ui' : '11px system-ui'
    const lastName = truncateText(ctx, person.lastName || '', maxTextW)
    ctx.fillStyle = textSecondary
    ctx.fillText(lastName, textX, y + CARD_HEIGHT / 2 + 9)

    // "TRAŽENO" label above source - more prominent
    if (isSource) {
      const labelText = '★ TRAŽENO'
      ctx.font = 'bold 10px system-ui'
      const lw = ctx.measureText(labelText).width + 12
      const lx = x + CARD_WIDTH / 2 - lw / 2
      const ly = y - 20

      roundRect(ctx, lx, ly, lw, 16, 8)
      ctx.fillStyle = colors.sourceBorder
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(labelText, x + CARD_WIDTH / 2, ly + 8)
    }

    // Checkmark badge for selected (not source)
    if (isSelected && !isSource) {
      const badgeX = x + CARD_WIDTH - 8
      const badgeY = y - 4
      ctx.beginPath()
      ctx.arc(badgeX, badgeY, 10, 0, Math.PI * 2)
      ctx.fillStyle = '#10b981'
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(badgeX - 4, badgeY + 1)
      ctx.lineTo(badgeX - 1, badgeY + 4)
      ctx.lineTo(badgeX + 5, badgeY - 3)
      ctx.stroke()
    }
  }
}

// Check if a person can be selected
function canSelect(personId: number): boolean {
  if (selectedIds.value.has(personId)) return true
  const connected = getConnectedPersons(personId)
  return connected.some(c => c.person.id && selectedIds.value.has(c.person.id))
}

// Check if selection is valid
function isSelectionValid(personId: number): boolean {
  if (!props.sourcePerson?.id) return false
  if (personId === props.sourcePerson.id) return true

  const visited = new Set<number>()
  const toVisit = [props.sourcePerson.id]

  while (toVisit.length > 0) {
    const currentId = toVisit.shift()!
    if (visited.has(currentId)) continue
    visited.add(currentId)

    if (currentId === personId) return true

    const connected = getConnectedPersons(currentId)
    for (const { person } of connected) {
      if (person.id && selectedIds.value.has(person.id) && !visited.has(person.id)) {
        toVisit.push(person.id)
      }
    }
  }

  return false
}

// Toggle person selection
function toggleSelection(personId: number) {
  if (!personId) return
  if (personId === props.sourcePerson?.id) return // Can't deselect source

  const newSelected = new Set(selectedIds.value)

  if (newSelected.has(personId)) {
    newSelected.delete(personId)

    // Verify all remaining selections are still valid
    const tempSelected = selectedIds.value
    selectedIds.value = newSelected

    let allValid = true
    for (const id of newSelected) {
      if (!isSelectionValid(id)) {
        allValid = false
        break
      }
    }

    if (!allValid) {
      selectedIds.value = tempSelected
      return
    }

    selectedIds.value = newSelected
  } else {
    if (!canSelect(personId)) return

    newSelected.add(personId)
    selectedIds.value = newSelected
  }

  drawTree()
}

// Handle canvas click - rectangular hit testing
function handleCanvasClick(event: MouseEvent) {
  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top

  for (const pos of nodePositions.value) {
    if (x >= pos.x && x <= pos.x + CARD_WIDTH && y >= pos.y && y <= pos.y + CARD_HEIGHT && pos.person.id) {
      toggleSelection(pos.person.id)
      return
    }
  }
}

// Handle canvas mouse move - rectangular hit testing
function handleCanvasMouseMove(event: MouseEvent) {
  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top

  let foundHover = false
  for (const pos of nodePositions.value) {
    if (x >= pos.x && x <= pos.x + CARD_WIDTH && y >= pos.y && y <= pos.y + CARD_HEIGHT && pos.person.id) {
      if (hoveredId.value !== pos.person.id) {
        hoveredId.value = pos.person.id
        canvas.style.cursor = canSelect(pos.person.id) ? 'pointer' : 'not-allowed'
        drawTree()
      }
      foundHover = true
      break
    }
  }

  if (!foundHover && hoveredId.value !== null) {
    hoveredId.value = null
    canvas.style.cursor = 'default'
    drawTree()
  }
}

// Watch for modal open
watch(() => props.show, async (show) => {
  if (show && props.sourcePerson) {
    await loadSourceTree()
  }
})

// Get selected persons and their relationships
const selectedPersons = computed(() => {
  return treePersons.value.filter(p => p.id && selectedIds.value.has(p.id))
})

const selectedRelationships = computed(() => {
  return treeRelationships.value.filter(r => {
    return selectedIds.value.has(r.personId1) && selectedIds.value.has(r.personId2)
  })
})

// Handle copy
function handleCopy() {
  console.log('Copying', selectedPersons.value.length, 'persons and', selectedRelationships.value.length, 'relationships')
  emit('copy', selectedPersons.value, selectedRelationships.value)
}

// Handle close
function handleClose() {
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="modal-backdrop" @click.self="handleClose">
        <div class="modal-container">
          <!-- Header -->
          <div class="modal-header">
            <h2>Izaberi osobe za kopiranje</h2>
            <button class="close-btn" @click="handleClose">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>

          <!-- Source person info -->
          <div v-if="sourcePerson" class="source-info">
            <div class="source-avatar" :class="sourcePerson.gender || 'unknown'">
              {{ sourcePerson.firstName?.charAt(0) || '?' }}
            </div>
            <div class="source-details">
              <div class="source-name">{{ getDisplayName(sourcePerson) }}</div>
              <div class="source-meta">
                <span v-if="sourcePerson.birthDate">{{ sourcePerson.birthDate.substring(0, 4) }}</span>
                <span v-if="sourcePerson.birthPlace">{{ sourcePerson.birthPlace }}</span>
              </div>
            </div>
            <div class="source-badge">Izabrana osoba</div>
          </div>

          <!-- Instructions -->
          <div class="instructions">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="16" x2="12" y2="12"/>
              <line x1="12" y1="8" x2="12.01" y2="8"/>
            </svg>
            <span>Klikni na karticu da izabereš osobu. Možeš birati samo one koje su povezane sa već izabranim. Zelene linije = veze koje će biti kopirane.</span>
          </div>

          <!-- Tree canvas -->
          <div class="tree-content" ref="containerRef">
            <div v-if="isLoading" class="loading">
              <div class="spinner"></div>
              <span>Učitavanje stabla...</span>
            </div>

            <div v-else class="canvas-wrapper">
              <canvas
                ref="canvasRef"
                @click="handleCanvasClick"
                @mousemove="handleCanvasMouseMove"
              ></canvas>
            </div>
          </div>

          <!-- Footer -->
          <div class="modal-footer">
            <div class="selection-count">
              <strong>{{ selectedIds.size }}</strong> {{ selectedIds.size === 1 ? 'osoba' : 'osoba' }} izabrano
              <span v-if="selectedRelationships.length > 0" class="rel-count">
                ({{ selectedRelationships.length }} {{ selectedRelationships.length === 1 ? 'veza' : 'veza' }})
              </span>
            </div>
            <div class="footer-actions">
              <button class="cancel-btn" @click="handleClose">Otkaži</button>
              <button
                class="copy-btn"
                :disabled="selectedIds.size === 0"
                @click="handleCopy"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
                Kopiraj izabrane
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.modal-container {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 1100px;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid #e2e8f0;
}

.modal-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #1e293b;
}

.close-btn {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #f1f5f9;
  border-radius: 10px;
  color: #64748b;
  cursor: pointer;
}

.close-btn:hover {
  background: #e2e8f0;
  color: #334155;
}

.source-info {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 24px;
  background: #f0fdf4;
  border-bottom: 1px solid #bbf7d0;
}

.source-avatar {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 20px;
  font-weight: 600;
  color: white;
}

.source-avatar.male { background: linear-gradient(135deg, #3b82f6, #1d4ed8); }
.source-avatar.female { background: linear-gradient(135deg, #ec4899, #be185d); }
.source-avatar.unknown { background: linear-gradient(135deg, #94a3b8, #64748b); }

.source-details {
  flex: 1;
}

.source-name {
  font-size: 16px;
  font-weight: 600;
  color: #166534;
}

.source-meta {
  display: flex;
  gap: 8px;
  font-size: 13px;
  color: #15803d;
}

.source-meta span:not(:last-child)::after {
  content: '·';
  margin-left: 8px;
}

.source-badge {
  padding: 4px 12px;
  background: #10b981;
  color: white;
  font-size: 12px;
  font-weight: 500;
  border-radius: 20px;
}

.instructions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 24px;
  background: #fef3c7;
  color: #92400e;
  font-size: 13px;
}

.tree-content {
  flex: 1;
  overflow: auto;
  padding: 16px;
  background: #f8fafc;
  min-height: 350px;
  max-height: 55vh;
}

.loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 60px 20px;
  color: #64748b;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #3b82f6;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.canvas-wrapper {
  display: flex;
  justify-content: flex-start;
  min-height: 300px;
}

canvas {
  display: block;
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  border-top: 1px solid #e2e8f0;
  background: #ffffff;
}

.selection-count {
  font-size: 14px;
  color: #64748b;
}

.selection-count strong {
  color: #1e293b;
}

.rel-count {
  color: #10b981;
  margin-left: 4px;
}

.footer-actions {
  display: flex;
  gap: 10px;
}

.cancel-btn {
  padding: 10px 20px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.cancel-btn:hover {
  background: #f8fafc;
  color: #334155;
}

.copy-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border: none;
  background: linear-gradient(135deg, #10b981, #059669);
  color: white;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.copy-btn:hover:not(:disabled) {
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
}

.copy-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Dark mode */
:root.dark .modal-container {
  background: #1e293b;
}

:root.dark .modal-header {
  border-color: #334155;
}

:root.dark .modal-header h2 {
  color: #f1f5f9;
}

:root.dark .close-btn {
  background: #334155;
  color: #94a3b8;
}

:root.dark .close-btn:hover {
  background: #475569;
  color: #f1f5f9;
}

:root.dark .source-info {
  background: #064e3b;
  border-color: #065f46;
}

:root.dark .source-name {
  color: #6ee7b7;
}

:root.dark .source-meta {
  color: #a7f3d0;
}

:root.dark .instructions {
  background: #78350f;
  color: #fde68a;
}

:root.dark .tree-content {
  background: #0f172a;
}

:root.dark canvas {
  background: #1e293b;
}

:root.dark .modal-footer {
  background: #1e293b;
  border-color: #334155;
}

:root.dark .selection-count {
  color: #94a3b8;
}

:root.dark .selection-count strong {
  color: #f1f5f9;
}

:root.dark .cancel-btn {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

:root.dark .cancel-btn:hover {
  background: #475569;
  color: #f1f5f9;
}
</style>
