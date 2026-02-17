import { ref, Ref, watch } from 'vue'
import * as d3 from 'd3'
import type { Person, Family } from '../types'
import { formatFamilyName } from '../types'
import type { Relationship } from '../types'

export interface CosmicRendererOptions {
  container: Ref<HTMLDivElement | null>
  allPersons: Ref<Person[]>
  allRelationships: Ref<Relationship[]>
  allFamilies: Ref<Family[]>
  currentFamilyId: Ref<number | null>
  profilePictures: Ref<Map<number, string>>
  isDark: Ref<boolean>
  onFamilyClick: (familyId: number) => void
  onFamilySelect?: (familyId: number) => void
}

// =============================================================================
// GOURCE CONSTANTS (literal copy from dirnode.cpp)
// =============================================================================
const gGourceMinDirSize = 15.0
const gGourceForceGravity = 10.0
const gGourceDirPadding = 1.5

// =============================================================================
// GOURCE NODE STRUCTURE (maps to RDirNode)
// =============================================================================
interface FamilyNode {
  id: number
  familyId: number
  founder: Person
  members: Person[]
  // Physics state (maps to pos, accel, prev_accel in Gource)
  pos: { x: number; y: number }
  accel: { x: number; y: number }
  prev_accel: { x: number; y: number }
  // Tree structure
  parent: FamilyNode | null
  children: FamilyNode[]
  depth: number
  // Radius (maps to dir_radius, parent_radius in Gource)
  dir_radius: number
  parent_radius: number
  dir_area: number
  file_area: number
  visible_count: number
  // State
  position_initialized: boolean
  isVisible: boolean
  isActive: boolean
  // Rendering
  color: string
  // For quadtree bounds
  quadItemBounds: { min: { x: number; y: number }; max: { x: number; y: number } }
}

// =============================================================================
// VECTOR HELPERS (maps to GLM vec2 operations)
// =============================================================================
function vec2(x: number, y: number): { x: number; y: number } {
  return { x, y }
}

function vec2Length(v: { x: number; y: number }): number {
  return Math.sqrt(v.x * v.x + v.y * v.y)
}

function vec2Length2(v: { x: number; y: number }): number {
  return v.x * v.x + v.y * v.y
}

function vec2Normalise(v: { x: number; y: number }): { x: number; y: number } {
  const len = vec2Length(v)
  if (len < 0.00001) return { x: 0, y: 0 }
  return { x: v.x / len, y: v.y / len }
}

function vec2Sub(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } {
  return { x: a.x - b.x, y: a.y - b.y }
}

function vec2Add(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } {
  return { x: a.x + b.x, y: a.y + b.y }
}

function vec2Scale(v: { x: number; y: number }, s: number): { x: number; y: number } {
  return { x: v.x * s, y: v.y * s }
}

// Hash function to get deterministic direction from string (maps to vec2Hash in Gource)
function vec2Hash(str: string): { x: number; y: number } {
  let hash1 = 0
  let hash2 = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash1 = ((hash1 << 5) - hash1 + char) | 0
    hash2 = ((hash2 << 7) - hash2 + char) | 0
  }
  // Normalize to unit circle
  const angle = (hash1 % 360) * (Math.PI / 180)
  const magnitude = 0.5 + (Math.abs(hash2) % 100) / 200 // 0.5 to 1.0
  return { x: Math.cos(angle) * magnitude, y: Math.sin(angle) * magnitude }
}

// Theme colors
function getNodeColor(isDark: boolean): string {
  return isDark ? '#9ca3af' : '#1f2937'
}

function getLinkColor(isDark: boolean): string {
  return isDark ? '#6b7280' : '#374151'
}

// Member dot color - more subtle (lighter on light, darker on dark)
function getMemberColor(isDark: boolean): string {
  return isDark ? '#4b5563' : '#d1d5db'
}

// =============================================================================
// SIMPLE QUADTREE (for collision detection like Gource)
// =============================================================================
interface QuadTreeNode {
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  items: FamilyNode[]
  children: QuadTreeNode[] | null
}

function createQuadTree(items: FamilyNode[], bounds: { minX: number; minY: number; maxX: number; maxY: number }, depth = 0): QuadTreeNode {
  const node: QuadTreeNode = { bounds, items: [], children: null }

  if (depth > 6 || items.length <= 4) {
    node.items = items
    return node
  }

  const midX = (bounds.minX + bounds.maxX) / 2
  const midY = (bounds.minY + bounds.maxY) / 2

  const childBounds = [
    { minX: bounds.minX, minY: bounds.minY, maxX: midX, maxY: midY },
    { minX: midX, minY: bounds.minY, maxX: bounds.maxX, maxY: midY },
    { minX: bounds.minX, minY: midY, maxX: midX, maxY: bounds.maxY },
    { minX: midX, minY: midY, maxX: bounds.maxX, maxY: bounds.maxY },
  ]

  const childItems: FamilyNode[][] = [[], [], [], []]

  for (const item of items) {
    for (let i = 0; i < 4; i++) {
      const cb = childBounds[i]
      if (item.pos.x >= cb.minX && item.pos.x < cb.maxX &&
          item.pos.y >= cb.minY && item.pos.y < cb.maxY) {
        childItems[i].push(item)
        break
      }
    }
  }

  node.children = childBounds.map((cb, i) => createQuadTree(childItems[i], cb, depth + 1))
  return node
}

function queryQuadTree(qt: QuadTreeNode, bounds: { minX: number; minY: number; maxX: number; maxY: number }): FamilyNode[] {
  const result: FamilyNode[] = []

  // Check if bounds overlap
  if (bounds.maxX < qt.bounds.minX || bounds.minX > qt.bounds.maxX ||
      bounds.maxY < qt.bounds.minY || bounds.minY > qt.bounds.maxY) {
    return result
  }

  if (qt.children) {
    for (const child of qt.children) {
      result.push(...queryQuadTree(child, bounds))
    }
  } else {
    for (const item of qt.items) {
      if (item.quadItemBounds.max.x >= bounds.minX && item.quadItemBounds.min.x <= bounds.maxX &&
          item.quadItemBounds.max.y >= bounds.minY && item.quadItemBounds.min.y <= bounds.maxY) {
        result.push(item)
      }
    }
  }

  return result
}

// =============================================================================
// MAIN COMPOSABLE
// =============================================================================
export function useCosmicRendererV2(options: CosmicRendererOptions) {
  const {
    container,
    allPersons,
    allRelationships,
    allFamilies,
    currentFamilyId,
    profilePictures,
    isDark,
    onFamilyClick,
    onFamilySelect,
  } = options

  let svg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null = null
  let familyNodes: FamilyNode[] = []
  let rootNode: FamilyNode | null = null
  let animationFrameId: number | null = null
  let zoomBehavior: d3.ZoomBehavior<SVGSVGElement, unknown> | null = null
  const currentTransform = ref({ x: 0, y: 0, k: 1 })
  const viewDepth = ref(1)

  // ===========================================================================
  // GOURCE: calcRadius (literal port from dirnode.cpp)
  // ===========================================================================
  function calcRadius(node: FamilyNode): void {
    const total_file_area = node.file_area * node.visible_count

    let dir_area = total_file_area

    for (const child of node.children) {
      dir_area += child.dir_area
    }

    node.dir_area = dir_area
    node.dir_radius = Math.max(gGourceMinDirSize, Math.sqrt(dir_area) * gGourceDirPadding)
    node.parent_radius = Math.max(1.0, Math.sqrt(total_file_area) * gGourceDirPadding)
  }

  // ===========================================================================
  // GOURCE: distanceToParent (literal port from dirnode.cpp)
  // ===========================================================================
  function distanceToParent(node: FamilyNode): number {
    if (!node.parent) return 0

    const posd = vec2Length(vec2Sub(node.parent.pos, node.pos))
    const distance = posd - (node.dir_radius + node.parent.parent_radius)

    return distance
  }

  // ===========================================================================
  // GOURCE: updateQuadItemBounds (literal port from dirnode.cpp)
  // ===========================================================================
  function updateQuadItemBounds(node: FamilyNode): void {
    const radius = node.dir_radius
    node.quadItemBounds = {
      min: { x: node.pos.x - radius, y: node.pos.y - radius },
      max: { x: node.pos.x + radius, y: node.pos.y + radius }
    }
  }

  // ===========================================================================
  // GOURCE: setInitialPosition (literal port from dirnode.cpp)
  // ===========================================================================
  function setInitialPosition(node: FamilyNode): void {
    if (!node.parent) return

    const parentP = node.parent.parent

    // pos = parent->getPos()
    node.pos = { x: node.parent.pos.x, y: node.parent.pos.y }

    if (parentP != null) {
      // pos += normalise(normalise(parent->getPos() - parentP->getPos()) * 2.0f + vec2Hash(abspath))
      const parentDir = vec2Normalise(vec2Sub(node.parent.pos, parentP.pos))
      const hashOffset = vec2Hash(node.founder.firstName + node.founder.lastName + node.familyId)
      const combined = vec2Add(vec2Scale(parentDir, 2.0), hashOffset)
      const offset = vec2Normalise(combined)
      node.pos = vec2Add(node.pos, offset)
    } else {
      // pos += vec2Hash(abspath)
      const hashOffset = vec2Hash(node.founder.firstName + node.founder.lastName + node.familyId)
      node.pos = vec2Add(node.pos, hashOffset)
    }

    node.position_initialized = true
  }

  // ===========================================================================
  // GOURCE: applyForceDir (literal port from dirnode.cpp)
  // ===========================================================================
  function applyForceDir(node: FamilyNode, other: FamilyNode): void {
    if (node === other) return

    const dir = vec2Sub(other.pos, node.pos)

    const posd2 = vec2Length2(dir)
    const myradius = node.dir_radius
    const your_radius = other.dir_radius

    const sumradius = myradius + your_radius

    const distance2 = posd2 - sumradius * sumradius

    // Only apply force if overlapping (distance2 < 0)
    if (distance2 > 0.0) return

    const posd = Math.sqrt(posd2)

    const distance = posd - myradius - your_radius

    // Resolve overlap - random push if exactly overlapping
    if (posd < 0.00001) {
      const randDir = vec2Normalise(vec2((Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100))
      node.accel = vec2Add(node.accel, randDir)
      return
    }

    // accel += distance * normalise(dir)
    const normalDir = vec2Normalise(dir)
    node.accel = vec2Add(node.accel, vec2Scale(normalDir, distance))
  }

  // ===========================================================================
  // GOURCE: applyForces (literal port from dirnode.cpp)
  // ===========================================================================
  function applyForces(node: FamilyNode, quadtree: QuadTreeNode): void {
    // child nodes
    for (const child of node.children) {
      applyForces(child, quadtree)
    }

    if (node.parent == null) return

    // DirForceFunctor dff(this);
    // quadtree.visitItemsInBounds(quadItemBounds, dff);
    // Query quadtree for nearby nodes and apply collision forces
    const nearbyNodes = queryQuadTree(quadtree, {
      minX: node.quadItemBounds.min.x,
      minY: node.quadItemBounds.min.y,
      maxX: node.quadItemBounds.max.x,
      maxY: node.quadItemBounds.max.y
    })

    for (const nearby of nearbyNodes) {
      if (nearby !== node) {
        applyForceDir(node, nearby)
      }
    }

    // always call on parent no matter how far away
    applyForceDir(node, node.parent)

    // pull towards parent
    // float parent_dist = distanceToParent();
    const parent_dist = distanceToParent(node)

    // accel += gGourceForceGravity * parent_dist * normalise(parent->getPos() - pos);
    const toParent = vec2Normalise(vec2Sub(node.parent.pos, node.pos))
    node.accel = vec2Add(node.accel, vec2Scale(toParent, gGourceForceGravity * parent_dist))

    // dirs should be pushed along the parent_parent to parent normal by a force smaller than the parent radius force
    const pparent = node.parent.parent

    if (pparent != null) {
      // vec2 parent_edge = (parent->getPos() - pparent->getPos());
      const parent_edge = vec2Sub(node.parent.pos, pparent.pos)
      // vec2 parent_edge_normal = normalise(parent_edge);
      const parent_edge_normal = vec2Normalise(parent_edge)

      // vec2 dest = (parent->getPos() + (parent->getRadius() + getRadius()) * parent_edge_normal) - pos;
      const targetPos = vec2Add(
        node.parent.pos,
        vec2Scale(parent_edge_normal, node.parent.dir_radius + node.dir_radius)
      )
      const dest = vec2Sub(targetPos, node.pos)

      // accel += dest;
      node.accel = vec2Add(node.accel, dest)
    }

    // dirs should repulse from other dirs of this parent
    const siblings = node.parent.children
    if (siblings.length > 0) {
      let sib_accel = vec2(0, 0)

      let visible = 1

      for (const sibling of siblings) {
        if (sibling === node) continue
        if (!sibling.isVisible) continue

        visible++

        // sib_accel -= normalise(node->getPos() - pos);
        const sibDir = vec2Normalise(vec2Sub(sibling.pos, node.pos))
        sib_accel = vec2Sub(sib_accel, sibDir)
      }

      // parent circumference divided by the number of visible child nodes
      if (visible > 1) {
        // float slice_size = (parent->getRadius() * PI) / (float) (visible+1);
        const slice_size = (node.parent.dir_radius * Math.PI) / (visible + 1)
        // sib_accel *= slice_size;
        sib_accel = vec2Scale(sib_accel, slice_size)

        // accel += sib_accel;
        node.accel = vec2Add(node.accel, sib_accel)
      }
    }
  }

  // ===========================================================================
  // GOURCE: move (literal port from dirnode.cpp)
  // ===========================================================================
  function moveNode(node: FamilyNode, dt: number): void {
    // the root node is the centre of the world
    if (node.parent == null) {
      return
    }

    // initial position
    if (node.members.length > 0 && !node.position_initialized) {
      setInitialPosition(node)
    }

    // pos += accel * dt;
    node.pos = vec2Add(node.pos, vec2Scale(node.accel, dt))

    // Note: Gource has optional elasticity smoothing, we skip it for simplicity
    // (elasticity is 0 by default in Gource)

    // accel = vec2(0.0, 0.0);
    node.accel = vec2(0, 0)

    // Update quad bounds after move
    updateQuadItemBounds(node)
  }

  // Move all nodes recursively
  function moveAllNodes(node: FamilyNode, dt: number): void {
    moveNode(node, dt)
    for (const child of node.children) {
      moveAllNodes(child, dt)
    }
  }

  // ===========================================================================
  // BUILD FAMILY TREE
  // ===========================================================================
  function findFounder(familyId: number): Person | null {
    const members = allPersons.value.filter(p => p.familyId === familyId)
    if (members.length === 0) return null
    const withBirthDate = members.filter(p => p.birthDate)
    if (withBirthDate.length > 0) {
      withBirthDate.sort((a, b) => (a.birthDate || '').localeCompare(b.birthDate || ''))
      return withBirthDate[0]
    }
    return members[0]
  }

  function buildFamilyTree() {
    const activeFamilyId = currentFamilyId.value
    if (!activeFamilyId) return

    familyNodes = []
    const nodeMap = new Map<number, FamilyNode>()
    const nodeColor = getNodeColor(isDark.value)

    // Track families by depth
    const familyDepths = new Map<number, number>()
    const familyParents = new Map<number, number>()
    familyDepths.set(activeFamilyId, 0)

    // Find connected families via spouse relationships
    function findConnectedFamilies(familyId: number): number[] {
      const connected: number[] = []
      for (const rel of allRelationships.value) {
        if (rel.type === 'spouse') {
          const p1 = allPersons.value.find(p => p.id === rel.personId1)
          const p2 = allPersons.value.find(p => p.id === rel.personId2)
          if (p1?.familyId && p2?.familyId && p1.familyId !== p2.familyId) {
            if (p1.familyId === familyId && !familyDepths.has(p2.familyId)) {
              connected.push(p2.familyId)
            } else if (p2.familyId === familyId && !familyDepths.has(p1.familyId)) {
              connected.push(p1.familyId)
            }
          }
        }
      }
      return connected
    }

    // Build family tree by depth
    let currentLevel = [activeFamilyId]
    for (let depth = 1; depth <= viewDepth.value; depth++) {
      const nextLevel: number[] = []
      for (const familyId of currentLevel) {
        const connected = findConnectedFamilies(familyId)
        for (const connectedId of connected) {
          if (!familyDepths.has(connectedId)) {
            familyDepths.set(connectedId, depth)
            familyParents.set(connectedId, familyId)
            nextLevel.push(connectedId)
          }
        }
      }
      currentLevel = nextLevel
    }

    // Create FamilyNode for each family
    for (const [familyId, depth] of familyDepths) {
      const founder = findFounder(familyId)
      if (!founder) continue

      const members = allPersons.value.filter(p => p.familyId === familyId)
      const isActive = familyId === activeFamilyId

      // file_area = number of members * some constant (like file size in Gource)
      const file_area = members.length * 10  // Each member contributes 25 units of area (reduced from 100)

      const node: FamilyNode = {
        id: familyId,
        familyId,
        founder,
        members,
        pos: { x: 0, y: 0 },
        accel: { x: 0, y: 0 },
        prev_accel: { x: 0, y: 0 },
        parent: null,
        children: [],
        depth,
        dir_radius: gGourceMinDirSize,
        parent_radius: gGourceMinDirSize,
        dir_area: 0,
        file_area: file_area,
        visible_count: members.length,
        position_initialized: false,
        isVisible: true,
        isActive,
        color: nodeColor,
        quadItemBounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } }
      }

      familyNodes.push(node)
      nodeMap.set(familyId, node)

      if (isActive) {
        rootNode = node
      }
    }

    // Build parent-child relationships
    for (const [childId, parentId] of familyParents) {
      const child = nodeMap.get(childId)
      const parent = nodeMap.get(parentId)
      if (child && parent) {
        child.parent = parent
        parent.children.push(child)
      }
    }

    // Calculate radii (bottom-up)
    function calcRadiiRecursive(node: FamilyNode): void {
      for (const child of node.children) {
        calcRadiiRecursive(child)
      }
      calcRadius(node)
    }

    if (rootNode) {
      calcRadiiRecursive(rootNode)
    }

    // Initialize positions
    initializePositions()
  }

  function initializePositions() {
    if (!container.value || !rootNode) return

    const width = container.value.clientWidth
    const height = container.value.clientHeight
    const centerX = width / 2
    const centerY = height / 2

    // Root at center, position_initialized = true
    rootNode.pos = { x: centerX, y: centerY }
    rootNode.position_initialized = true
    updateQuadItemBounds(rootNode)

    // Children will be positioned via setInitialPosition during first move()
    // But we need to give them a starting position for quadtree
    function initChildPositions(node: FamilyNode) {
      for (const child of node.children) {
        // Start near parent with small offset
        child.pos = { x: node.pos.x, y: node.pos.y }
        updateQuadItemBounds(child)
        initChildPositions(child)
      }
    }

    initChildPositions(rootNode)
  }

  // ===========================================================================
  // SIMULATION STEP
  // ===========================================================================
  function simulationStep(dt: number) {
    if (!rootNode || familyNodes.length === 0) return

    // Build quadtree for collision detection
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const node of familyNodes) {
      minX = Math.min(minX, node.pos.x - node.dir_radius)
      minY = Math.min(minY, node.pos.y - node.dir_radius)
      maxX = Math.max(maxX, node.pos.x + node.dir_radius)
      maxY = Math.max(maxY, node.pos.y + node.dir_radius)
    }

    // Add padding
    const padding = 100
    const quadtree = createQuadTree(familyNodes, {
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding
    })

    // Apply forces starting from root
    applyForces(rootNode, quadtree)

    // Move all nodes
    moveAllNodes(rootNode, dt)
  }

  // ===========================================================================
  // SVG CREATION
  // ===========================================================================
  function createSvg() {
    if (!container.value) return null
    const width = container.value.clientWidth
    const height = container.value.clientHeight

    d3.select(container.value).select('svg').remove()

    svg = d3.select(container.value)
      .append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .style('background', isDark.value ? '#0a0a0f' : '#f0f4ff')

    // Glow filter
    const defs = svg.append('defs')
    const glow = defs.append('filter')
      .attr('id', 'cosmic-glow')
      .attr('x', '-50%').attr('y', '-50%')
      .attr('width', '200%').attr('height', '200%')
    glow.append('feGaussianBlur')
      .attr('in', 'SourceGraphic')
      .attr('stdDeviation', '4')

    // Star field
    const stars = svg.append('g').attr('class', 'stars')
    for (let i = 0; i < 80; i++) {
      stars.append('circle')
        .attr('cx', Math.random() * width)
        .attr('cy', Math.random() * height)
        .attr('r', Math.random() * 1.2 + 0.3)
        .attr('fill', isDark.value ? 'rgba(255,255,255,0.3)' : 'rgba(100,100,150,0.1)')
    }

    // Main group for zoom/pan
    const mainGroup = svg.append('g').attr('class', 'main-group')
    mainGroup.append('g').attr('class', 'links')
    mainGroup.append('g').attr('class', 'member-links')
    mainGroup.append('g').attr('class', 'nodes')
    mainGroup.append('g').attr('class', 'members')
    mainGroup.append('g').attr('class', 'labels')  // Labels on top

    return svg
  }

  // ===========================================================================
  // RENDERING
  // ===========================================================================
  function render() {
    if (!svg) return

    const mainGroup = svg.select<SVGGElement>('g.main-group')
    if (mainGroup.empty()) return

    const linkColor = getLinkColor(isDark.value)

    // Render family-to-family links
    const linksGroup = mainGroup.select('g.links')
    const linkData = familyNodes.filter(n => n.parent).map(n => ({
      source: n.parent!,
      target: n,
    }))

    const linkSel = linksGroup.selectAll<SVGLineElement, typeof linkData[0]>('line')
      .data(linkData, d => `${d.source.id}-${d.target.id}`)

    linkSel.enter()
      .append('line')
      .attr('stroke', linkColor)
      .attr('stroke-width', 0.5)
      .attr('stroke-opacity', 0.4)
      .merge(linkSel)
      .attr('x1', d => d.source.pos.x)
      .attr('y1', d => d.source.pos.y)
      .attr('x2', d => d.target.pos.x)
      .attr('y2', d => d.target.pos.y)

    linkSel.exit().remove()

    // Render family nodes (founders)
    const nodesGroup = mainGroup.select('g.nodes')
    const nodeSel = nodesGroup.selectAll<SVGGElement, FamilyNode>('g.family-node')
      .data(familyNodes, d => d.id)

    const nodeEnter = nodeSel.enter()
      .append('g')
      .attr('class', 'family-node')
      .attr('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        onFamilyClick(d.familyId)
      })

    // Atmosphere glow
    nodeEnter.append('circle')
      .attr('class', 'atmosphere')
      .attr('fill', d => d.color)
      .attr('opacity', 0.03)

    // Helper to get founder radius
    const getFounderRadius = (d: FamilyNode) => d.isActive ? 20 : (d.depth === 1 ? 14 : 11)

    // Main circle or image
    nodeEnter.each(function(d) {
      const g = d3.select(this)
      const photoUrl = profilePictures.value.get(d.founder.id!)
      const radius = getFounderRadius(d)

      if (photoUrl) {
        const clipId = `clip-v2-${d.id}`
        svg!.select('defs')
          .append('clipPath')
          .attr('id', clipId)
          .append('circle')
          .attr('cx', 0)
          .attr('cy', 0)
          .attr('r', radius)

        g.append('image')
          .attr('class', 'founder-image')
          .attr('href', photoUrl)
          .attr('preserveAspectRatio', 'xMidYMid slice')
          .attr('clip-path', `url(#${clipId})`)
          .attr('width', radius * 2)
          .attr('height', radius * 2)
          .attr('x', -radius)
          .attr('y', -radius)

        g.append('circle')
          .attr('class', 'founder-ring')
          .attr('fill', 'none')
          .attr('stroke', d.color)
          .attr('stroke-width', d.isActive ? 2 : 1.5)
          .attr('r', radius)
      } else {
        g.append('circle')
          .attr('class', 'founder-bg')
          .attr('fill', isDark.value ? '#1a1a2e' : '#ffffff')
          .attr('stroke', d.color)
          .attr('stroke-width', d.isActive ? 2 : 1.5)
          .attr('r', radius)

        g.append('text')
          .attr('class', 'founder-initial')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'central')
          .attr('font-weight', 'bold')
          .attr('fill', d.color)
          .attr('font-size', radius * 0.8)
          .text(d.founder.firstName?.charAt(0) || '?')
      }

    })

    // Update positions and sizes
    const nodeUpdate = nodeSel.merge(nodeEnter)
    nodeUpdate.attr('transform', d => `translate(${d.pos.x},${d.pos.y})`)

    nodeUpdate.select('circle.atmosphere')
      .attr('r', d => d.dir_radius + 30)

    nodeSel.exit().remove()

    // Render members around their founder
    const membersGroup = mainGroup.select('g.members')
    const allMembers: Array<{ person: Person; familyNode: FamilyNode; angle: number; ring: number }> = []

    for (const familyNode of familyNodes) {
      const nonFounderMembers = familyNode.members.filter(m => m.id !== familyNode.founder.id)

      nonFounderMembers.forEach((person, i) => {
        const ring = Math.floor(i / 12)
        const indexInRing = i % 12
        const ringCount = Math.min(12, nonFounderMembers.length - ring * 12)
        const angle = (2 * Math.PI * indexInRing) / ringCount - Math.PI / 2

        allMembers.push({
          person,
          familyNode,
          angle,
          ring,
        })
      })
    }

    const memberSel = membersGroup.selectAll<SVGCircleElement, typeof allMembers[0]>('circle.member')
      .data(allMembers, d => d.person.id!)

    const memberColor = getMemberColor(isDark.value)
    memberSel.enter()
      .append('circle')
      .attr('class', 'member')
      .attr('r', 4)
      .attr('fill', memberColor)
      .attr('opacity', 0.8)
      .merge(memberSel)
      .attr('cx', d => {
        const founderR = d.familyNode.isActive ? 20 : (d.familyNode.depth === 1 ? 14 : 11)
        const ringDist = founderR + 8 + d.ring * 10
        return d.familyNode.pos.x + Math.cos(d.angle) * ringDist
      })
      .attr('cy', d => {
        const founderR = d.familyNode.isActive ? 20 : (d.familyNode.depth === 1 ? 14 : 11)
        const ringDist = founderR + 8 + d.ring * 10
        return d.familyNode.pos.y + Math.sin(d.angle) * ringDist
      })

    memberSel.exit().remove()

    // Member links to founder
    const memberLinksGroup = mainGroup.select('g.member-links')
    const memberLinkSel = memberLinksGroup.selectAll<SVGLineElement, typeof allMembers[0]>('line')
      .data(allMembers, d => d.person.id!)

    memberLinkSel.enter()
      .append('line')
      .attr('stroke', linkColor)
      .attr('stroke-width', 0.3)
      .attr('stroke-opacity', 0.3)
      .merge(memberLinkSel)
      .attr('x1', d => d.familyNode.pos.x)
      .attr('y1', d => d.familyNode.pos.y)
      .attr('x2', d => {
        const founderR = d.familyNode.isActive ? 20 : (d.familyNode.depth === 1 ? 14 : 11)
        const ringDist = founderR + 8 + d.ring * 10
        return d.familyNode.pos.x + Math.cos(d.angle) * ringDist
      })
      .attr('y2', d => {
        const founderR = d.familyNode.isActive ? 20 : (d.familyNode.depth === 1 ? 14 : 11)
        const ringDist = founderR + 8 + d.ring * 10
        return d.familyNode.pos.y + Math.sin(d.angle) * ringDist
      })

    memberLinkSel.exit().remove()

    // Render labels on top of everything
    const labelsGroup = mainGroup.select('g.labels')

    // Family name labels
    const labelData = familyNodes.map(node => {
      const family = allFamilies.value.find(f => f.id === node.familyId)
      const origin = node.founder.birthPlace || node.founder.residenceLocation || null
      return { node, family, origin }
    }).filter(d => d.family)

    const labelSel = labelsGroup.selectAll<SVGGElement, typeof labelData[0]>('g.family-label')
      .data(labelData, d => d.node.id)

    const labelEnter = labelSel.enter()
      .append('g')
      .attr('class', 'family-label')

    labelEnter.append('text')
      .attr('class', 'family-name')
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .attr('fill', isDark.value ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)')
      .style('font-family', "'Libre Baskerville', serif")
      .style('pointer-events', 'all')
      .style('cursor', 'pointer')
      .text(d => formatFamilyName(d.family!.name))
      .on('click', (event, d) => {
        event.stopPropagation()
        if (!d.node.isActive && onFamilySelect) {
          onFamilySelect(d.node.familyId)
        }
      })

    labelEnter.each(function(d) {
      if (d.origin) {
        d3.select(this).append('text')
          .attr('class', 'family-origin')
          .attr('text-anchor', 'middle')
          .attr('font-size', '9px')
          .attr('font-weight', '400')
          .attr('fill', isDark.value ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)')
          .style('font-family', "'Libre Baskerville', serif")
          .text(d.origin)
      }
    })

    // Update label positions (below nodes)
    const labelUpdate = labelSel.merge(labelEnter)
    labelUpdate.attr('transform', d => {
      const radius = d.node.isActive ? 20 : (d.node.depth === 1 ? 14 : 11)
      return `translate(${d.node.pos.x},${d.node.pos.y + radius + 16})`
    })

    labelUpdate.select('text.family-origin')
      .attr('y', 12)

    labelSel.exit().remove()
  }

  // ===========================================================================
  // ANIMATION LOOP
  // ===========================================================================
  let lastTime = 0

  function animationLoop(timestamp: number) {
    if (lastTime === 0) lastTime = timestamp
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05) // Cap at 50ms
    lastTime = timestamp

    simulationStep(dt)
    render()
    animationFrameId = requestAnimationFrame(animationLoop)
  }

  // ===========================================================================
  // ZOOM
  // ===========================================================================
  function setupZoom() {
    if (!svg || !container.value) return

    zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 3])
      .on('zoom', (event) => {
        currentTransform.value = { x: event.transform.x, y: event.transform.y, k: event.transform.k }
        svg?.select('g.main-group').attr('transform', event.transform.toString())
      })

    svg.call(zoomBehavior)
      .call(zoomBehavior.transform, d3.zoomIdentity.scale(1))
  }

  function zoomIn() {
    if (!svg || !zoomBehavior) return
    svg.transition().duration(300).call(zoomBehavior.scaleBy, 1.5)
  }

  function zoomOut() {
    if (!svg || !zoomBehavior) return
    svg.transition().duration(300).call(zoomBehavior.scaleBy, 0.67)
  }

  function resetZoom() {
    if (!svg || !zoomBehavior || !container.value) return
    svg.transition().duration(500).call(
      zoomBehavior.transform,
      d3.zoomIdentity.scale(1)
    )
  }

  // ===========================================================================
  // LIFECYCLE
  // ===========================================================================
  function initialize() {
    buildFamilyTree()
    createSvg()
    if (!svg) return

    setupZoom()
    render()

    // Start animation loop
    lastTime = 0
    animationFrameId = requestAnimationFrame(animationLoop)
  }

  function cleanup() {
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }
    if (container.value) {
      d3.select(container.value).select('svg').remove()
    }
    svg = null
    familyNodes = []
    rootNode = null
    lastTime = 0
  }

  function refresh() {
    cleanup()
    initialize()
  }

  // Update colors without full rebuild when theme changes
  watch(isDark, () => {
    if (!svg) return

    // Update background
    svg.style('background', isDark.value ? '#0a0a0f' : '#f0f4ff')

    // Update star colors
    svg.selectAll('g.stars circle')
      .attr('fill', isDark.value ? 'rgba(255,255,255,0.3)' : 'rgba(100,100,150,0.1)')

    // Update node colors
    const nodeColor = getNodeColor(isDark.value)
    for (const node of familyNodes) {
      node.color = nodeColor
    }

    // Update link colors
    const linkColor = getLinkColor(isDark.value)
    svg.selectAll('g.links line').attr('stroke', linkColor)
    svg.selectAll('g.member-links line').attr('stroke', linkColor)

    // Update node colors in DOM
    svg.selectAll('g.family-node circle.founder-bg')
      .attr('fill', isDark.value ? '#1a1a2e' : '#ffffff')
    svg.selectAll('g.family-node circle.founder-ring')
      .attr('stroke', nodeColor)
    svg.selectAll('g.family-node circle.founder-bg')
      .attr('stroke', nodeColor)
    svg.selectAll('g.family-node text.founder-initial')
      .attr('fill', nodeColor)
    svg.selectAll('g.family-label text.family-name')
      .attr('fill', isDark.value ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)')
    svg.selectAll('g.family-label text.family-origin')
      .attr('fill', isDark.value ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)')
    svg.selectAll('g.family-node circle.atmosphere')
      .attr('fill', nodeColor)
    svg.selectAll('g.members circle.member')
      .attr('fill', getMemberColor(isDark.value))
  })

  function toggleDepth() {
    const newDepth = viewDepth.value === 1 ? 2 : 1
    setDepth(newDepth)
  }

  function setDepth(depth: 1 | 2) {
    if (viewDepth.value === depth) return

    const oldDepth = viewDepth.value
    viewDepth.value = depth

    if (depth > oldDepth) {
      expandToDepth(depth)
    } else {
      contractToDepth(depth)
    }
  }

  function expandToDepth(newDepth: number) {
    if (!rootNode) return

    const nodeMap = new Map<number, FamilyNode>()
    for (const node of familyNodes) {
      nodeMap.set(node.familyId, node)
    }

    const nodeColor = getNodeColor(isDark.value)

    const currentMaxDepth = Math.max(...familyNodes.map(n => n.depth))
    const familiesToExpand = familyNodes.filter(n => n.depth === currentMaxDepth)

    for (const parentNode of familiesToExpand) {
      const connectedFamilies = findConnectedFamiliesForNode(parentNode.familyId, nodeMap)

      for (const familyId of connectedFamilies) {
        if (nodeMap.has(familyId)) continue

        const founder = findFounder(familyId)
        if (!founder) continue

        const members = allPersons.value.filter(p => p.familyId === familyId)
        const file_area = members.length * 10

        const newNode: FamilyNode = {
          id: familyId,
          familyId,
          founder,
          members,
          pos: { x: parentNode.pos.x, y: parentNode.pos.y },
          accel: { x: 0, y: 0 },
          prev_accel: { x: 0, y: 0 },
          parent: parentNode,
          children: [],
          depth: newDepth,
          dir_radius: gGourceMinDirSize,
          parent_radius: gGourceMinDirSize,
          dir_area: 0,
          file_area: file_area,
          visible_count: members.length,
          position_initialized: false, // Will be set by setInitialPosition in move()
          isVisible: true,
          isActive: false,
          color: nodeColor,
          quadItemBounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } }
        }

        // Calculate radius
        calcRadius(newNode)
        updateQuadItemBounds(newNode)

        parentNode.children.push(newNode)
        familyNodes.push(newNode)
        nodeMap.set(familyId, newNode)
      }
    }

    // Recalculate parent radii
    function recalcRadii(node: FamilyNode): void {
      for (const child of node.children) {
        recalcRadii(child)
      }
      calcRadius(node)
    }
    recalcRadii(rootNode)
  }

  function contractToDepth(newDepth: number) {
    const nodesToRemove = familyNodes.filter(n => n.depth > newDepth)

    for (const node of nodesToRemove) {
      if (node.parent) {
        node.parent.children = node.parent.children.filter(c => c !== node)
      }
    }

    familyNodes = familyNodes.filter(n => n.depth <= newDepth)

    // Recalculate radii
    if (rootNode) {
      function recalcRadii(node: FamilyNode): void {
        for (const child of node.children) {
          recalcRadii(child)
        }
        calcRadius(node)
      }
      recalcRadii(rootNode)
    }
  }

  function findConnectedFamiliesForNode(familyId: number, existingNodes: Map<number, FamilyNode>): number[] {
    const connected: number[] = []
    for (const rel of allRelationships.value) {
      if (rel.type === 'spouse') {
        const p1 = allPersons.value.find(p => p.id === rel.personId1)
        const p2 = allPersons.value.find(p => p.id === rel.personId2)
        if (p1?.familyId && p2?.familyId && p1.familyId !== p2.familyId) {
          if (p1.familyId === familyId && !existingNodes.has(p2.familyId)) {
            connected.push(p2.familyId)
          } else if (p2.familyId === familyId && !existingNodes.has(p1.familyId)) {
            connected.push(p1.familyId)
          }
        }
      }
    }
    return connected
  }

  return {
    initialize,
    cleanup,
    refresh,
    zoomIn,
    zoomOut,
    resetZoom,
    currentTransform,
    viewDepth,
    toggleDepth,
    setDepth,
  }
}
