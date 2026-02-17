import { ref, Ref, watch } from 'vue'
import * as d3 from 'd3'
import type { Person, Family } from '../types'
import { formatFamilyName, getDisplayName } from '../types'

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

import type { Relationship } from '../types'

// Node types for the simulation
interface PersonNode extends d3.SimulationNodeDatum {
  id: number
  person: Person
  familyId: number
  isFounder: boolean
  isConnector: boolean  // Married to someone from another family
  connectedToFamilyId?: number  // If connector, which family they connect to
  color: string
  radius: number
  depth: number  // 0 = active family, 1 = directly connected, 2 = connected to connected
  mass?: number  // For forceManyBody - higher mass = harder to push
}

interface PersonLink extends d3.SimulationLinkDatum<PersonNode> {
  source: PersonNode | number
  target: PersonNode | number
  type: 'family' | 'spouse'  // family = member-to-founder, spouse = cross-family connection
}

// Theme-aware colors
function getNodeColor(isDark: boolean): string {
  return isDark ? '#9ca3af' : '#1f2937'  // gray-400 for dark, gray-800 for light
}

function getLinkColor(isDark: boolean): string {
  return isDark ? '#6b7280' : '#374151'  // gray-500 for dark, gray-700 for light
}

export function useCosmicRenderer(options: CosmicRendererOptions) {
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
  let simulation: d3.Simulation<PersonNode, PersonLink> | null = null
  let nodes: PersonNode[] = []
  let links: PersonLink[] = []
  let familyColorMap = new Map<number, string>()
  let zoomBehavior: d3.ZoomBehavior<SVGSVGElement, unknown> | null = null
  const currentTransform = ref({ x: 0, y: 0, k: 1 })

  // Depth control: 1 = only direct connections, 2 = connections of connections
  const viewDepth = ref(1)

  // Track which nodes have been revealed for animation
  let revealedNodes = new Set<number>()
  let animationTimers: number[] = []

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

  // Store connector pairs for positioning
  let connectorPairs: Array<{ node1: PersonNode; node2: PersonNode }> = []
  let foundersMap = new Map<number, PersonNode>()

  // Track which family each family is connected through (for spawn positioning)
  let familyParentMap = new Map<number, number>()  // familyId -> parentFamilyId

  // Center point for animation spawning
  let graphCenter = { x: 0, y: 0 }

  // Update connector positions to stay on the line between founders
  // Skip founders - they maintain their radial position
  function updateConnectorPositions() {
    for (const pair of connectorPairs) {
      const founder1 = foundersMap.get(pair.node1.familyId)
      const founder2 = foundersMap.get(pair.node2.familyId)

      if (founder1 && founder2) {
        const f1x = founder1.fx ?? founder1.x ?? 0
        const f1y = founder1.fy ?? founder1.y ?? 0
        const f2x = founder2.fx ?? founder2.x ?? 0
        const f2y = founder2.fy ?? founder2.y ?? 0

        // Position connectors close to their founder (orbiting the nucleus)
        // t1 = close to founder1, t2 = close to founder2
        const t1 = 0.12  // Very close to founder1
        const t2 = 0.88  // Very close to founder2

        // node1 belongs to founder1's family, node2 to founder2's family
        if (pair.node1.familyId === founder1.familyId) {
          // Only fix position if not a founder
          if (!pair.node1.isFounder) {
            pair.node1.fx = f1x + (f2x - f1x) * t1
            pair.node1.fy = f1y + (f2y - f1y) * t1
          }
          if (!pair.node2.isFounder) {
            pair.node2.fx = f1x + (f2x - f1x) * t2
            pair.node2.fy = f1y + (f2y - f1y) * t2
          }
        } else {
          if (!pair.node2.isFounder) {
            pair.node2.fx = f1x + (f2x - f1x) * t1
            pair.node2.fy = f1y + (f2y - f1y) * t1
          }
          if (!pair.node1.isFounder) {
            pair.node1.fx = f1x + (f2x - f1x) * t2
            pair.node1.fy = f1y + (f2y - f1y) * t2
          }
        }
      }
    }
  }

  function buildGraph() {
    const activeFamilyId = currentFamilyId.value
    if (!activeFamilyId) return

    // Track families by depth level
    const familyDepths = new Map<number, number>()  // familyId -> depth
    familyDepths.set(activeFamilyId, 0)

    // Track all cross-family spouse connections
    const spouseConnections = new Map<number, number>()  // personId -> spouseFamilyId
    const spousePairs: Array<{ p1Id: number; p2Id: number }> = []

    // Helper to find connected families for a given family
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

    // Build families level by level up to viewDepth
    // Track parent family for spawn positioning
    familyParentMap.clear()
    let currentLevelFamilies = [activeFamilyId]
    for (let depth = 1; depth <= viewDepth.value; depth++) {
      const nextLevelFamilies: number[] = []
      for (const familyId of currentLevelFamilies) {
        const connected = findConnectedFamilies(familyId)
        for (const connectedId of connected) {
          if (!familyDepths.has(connectedId)) {
            familyDepths.set(connectedId, depth)
            familyParentMap.set(connectedId, familyId)  // Track which family it connects to
            nextLevelFamilies.push(connectedId)
          }
        }
      }
      currentLevelFamilies = nextLevelFamilies
    }

    // Now collect all spouse pairs and connections for included families
    for (const rel of allRelationships.value) {
      if (rel.type === 'spouse') {
        const p1 = allPersons.value.find(p => p.id === rel.personId1)
        const p2 = allPersons.value.find(p => p.id === rel.personId2)
        if (p1?.familyId && p2?.familyId && p1.familyId !== p2.familyId) {
          // Only include if both families are in our view
          if (familyDepths.has(p1.familyId) && familyDepths.has(p2.familyId)) {
            spouseConnections.set(p1.id!, p2.familyId)
            spouseConnections.set(p2.id!, p1.familyId)
            spousePairs.push({ p1Id: p1.id!, p2Id: p2.id! })
          }
        }
      }
    }

    // All families use the same theme-aware color
    familyColorMap.clear()
    const nodeColor = getNodeColor(isDark.value)
    for (const familyId of familyDepths.keys()) {
      familyColorMap.set(familyId, nodeColor)
    }

    // Build nodes - one per person in included families
    nodes = []
    const nodeMap = new Map<number, PersonNode>()
    foundersMap = new Map<number, PersonNode>()

    for (const [familyId, depth] of familyDepths) {
      const founder = findFounder(familyId)
      const members = allPersons.value.filter(p => p.familyId === familyId)
      const color = familyColorMap.get(familyId) || '#888'
      const isActive = familyId === activeFamilyId

      for (const person of members) {
        const isFounder = person.id === founder?.id
        const isConnector = spouseConnections.has(person.id!)
        const connectedToFamilyId = spouseConnections.get(person.id!)

        // Scale down node sizes for deeper levels
        // Founders 30% smaller than before: 28->20, 20->14, 16->11
        // Connectors same size as regular members (4)
        let radius: number
        if (isFounder) {
          radius = isActive ? 20 : (depth === 1 ? 14 : 11)
        } else {
          radius = 4  // Same size for all members including connectors
        }

        const node: PersonNode = {
          id: person.id!,
          person,
          familyId,
          isFounder,
          isConnector,
          connectedToFamilyId,
          color,
          radius,
          depth,
        }


        nodes.push(node)
        nodeMap.set(person.id!, node)

        if (isFounder) {
          foundersMap.set(familyId, node)
        }
      }
    }

    // Build connector pairs for positioning
    connectorPairs = []
    for (const pair of spousePairs) {
      const node1 = nodeMap.get(pair.p1Id)
      const node2 = nodeMap.get(pair.p2Id)
      if (node1 && node2) {
        connectorPairs.push({ node1, node2 })
      }
    }

    // Build links - each member connects to their family founder
    links = []
    for (const node of nodes) {
      if (!node.isFounder) {
        const founder = foundersMap.get(node.familyId)
        if (founder) {
          links.push({
            source: node,
            target: founder,
            type: 'family',
          })
        }
      }
    }

    // Add spouse links between connectors
    for (const pair of connectorPairs) {
      links.push({
        source: pair.node1,
        target: pair.node2,
        type: 'spouse',
      })
    }
  }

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

    return svg
  }

  function initSimulation() {
    if (!container.value) return
    const width = container.value.clientWidth
    const height = container.value.clientHeight
    const centerX = width / 2
    const centerY = height / 2
    graphCenter = { x: centerX, y: centerY }

    // Fix the active family founder at center
    const activeFounder = nodes.find(n => n.isFounder && n.familyId === currentFamilyId.value)
    if (activeFounder) {
      activeFounder.fx = centerX
      activeFounder.fy = centerY
    }

    // Connected founders start spread around center at different angles
    // This ensures they don't all cluster in one direction
    const connectedFounders = nodes.filter(n => n.isFounder && n.familyId !== currentFamilyId.value)
    const angleStep = (2 * Math.PI) / Math.max(connectedFounders.length, 1)
    connectedFounders.forEach((founder, i) => {
      // Start at different angles around center, small distance out
      const angle = angleStep * i - Math.PI / 2  // Start from top
      const startDist = 50  // Small initial distance
      founder.x = centerX + Math.cos(angle) * startDist
      founder.y = centerY + Math.sin(angle) * startDist
      // NO fx/fy - founders are free to move via physics
    })

    // Initial position for connectors (will be updated each tick)
    updateConnectorPositions()

    // Custom gravity force - pulls members toward their founder (like Gource)
    // Gource uses: accel += gravity * distance * direction (gravity = 10.0)
    // Connected founders are pulled toward their parent family's founder (tree grows outward)
    function gravityToFounder(alpha: number) {
      const memberStrength = 0.5  // Strong gravity for members toward founder
      const founderGravityStrength = 0.02  // Gentle pull for connected founders toward their parent

      for (const node of nodes) {
        if (node.fx !== undefined) continue  // Skip fixed nodes

        // Connected founders: pull toward their parent family's founder (not center)
        // This makes the tree grow outward like Gource
        if (node.isFounder && node.familyId !== currentFamilyId.value) {
          const parentFamilyId = familyParentMap.get(node.familyId)
          let targetX = centerX
          let targetY = centerY

          if (parentFamilyId !== undefined) {
            const parentFounder = foundersMap.get(parentFamilyId)
            if (parentFounder) {
              targetX = parentFounder.fx ?? parentFounder.x ?? centerX
              targetY = parentFounder.fy ?? parentFounder.y ?? centerY
            }
          }

          const dx = targetX - (node.x ?? 0)
          const dy = targetY - (node.y ?? 0)
          node.vx = (node.vx ?? 0) + dx * founderGravityStrength * alpha
          node.vy = (node.vy ?? 0) + dy * founderGravityStrength * alpha
          continue
        }

        // Members: pull toward their founder
        if (!node.isFounder) {
          const founder = foundersMap.get(node.familyId)
          if (!founder) continue

          const targetX = founder.fx ?? founder.x ?? 0
          const targetY = founder.fy ?? founder.y ?? 0

          const dx = targetX - (node.x ?? 0)
          const dy = targetY - (node.y ?? 0)

          node.vx = (node.vx ?? 0) + dx * memberStrength * alpha
          node.vy = (node.vy ?? 0) + dy * memberStrength * alpha
        }
      }
    }

    // Set mass based on depth - depth-1 founders are harder to push (high mass)
    for (const node of nodes) {
      if (node.isFounder) {
        // Depth-1 founders have high mass (hard to move), depth-2 have low mass
        node.mass = node.depth === 1 ? 10 : 1
      } else {
        node.mass = 1
      }
    }

    simulation = d3.forceSimulation<PersonNode>(nodes)
      // Custom gravity toward parent (Gource-style)
      .force('gravity', gravityToFounder)
      // Only depth-1 founders repel - depth-2 can't push anything
      // Depth-2 will be pushed outward by depth-1 repulsion + gravity to parent
      .force('founderSpread', d3.forceManyBody<PersonNode>()
        .strength(d => {
          if (!d.isFounder) return 0
          return d.depth === 1 ? -80 : 0  // Only depth-1 repels
        })
        .distanceMax(250)
      )
      // Collision for stacking members on founder edge
      .force('collision', d3.forceCollide<PersonNode>()
        .radius(d => d.radius)
        .strength(1)
        .iterations(4)
      )
      .alphaDecay(0.01)
      .velocityDecay(0.4)
      .on('tick', () => {
        // Update connector positions to stay on founder-to-founder lines
        updateConnectorPositions()
        render()
      })
  }

  function render() {
    if (!svg) return

    const mainGroup = svg.select<SVGGElement>('g.main-group')
    if (mainGroup.empty()) return

    // Render links
    const linkSel = mainGroup.select('g.links')
      .selectAll<SVGLineElement, PersonLink>('line')
      .data(links.filter(l => {
        const source = l.source as PersonNode
        const target = l.target as PersonNode
        return revealedNodes.has(source.id) && revealedNodes.has(target.id)
      }), d => `${(d.source as PersonNode).id}-${(d.target as PersonNode).id}`)

    linkSel.enter()
      .append('line')
      .attr('stroke', getLinkColor(isDark.value))
      .attr('stroke-width', 0.5)  // Thin elegant lines
      .attr('stroke-opacity', d => d.type === 'spouse' ? 0.5 : 0.35)
      .merge(linkSel)
      .attr('x1', d => (d.source as PersonNode).x || 0)
      .attr('y1', d => (d.source as PersonNode).y || 0)
      .attr('x2', d => (d.target as PersonNode).x || 0)
      .attr('y2', d => (d.target as PersonNode).y || 0)

    linkSel.exit().remove()

    // Render nodes
    const nodeSel = mainGroup.select('g.nodes')
      .selectAll<SVGGElement, PersonNode>('g.node')
      .data(nodes.filter(n => revealedNodes.has(n.id)), d => d.id)

    const nodeEnter = nodeSel.enter()
      .append('g')
      .attr('class', 'node')
      .attr('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        if (d.isFounder) {
          onFamilyClick(d.familyId)
        }
      })

    // Founder nodes get special treatment
    nodeEnter.filter(d => d.isFounder).each(function(d) {
      const g = d3.select(this)
      const photoUrl = profilePictures.value.get(d.id)

      // Glow/atmosphere
      g.append('circle')
        .attr('class', 'atmosphere')
        .attr('r', d.radius + 30)
        .attr('fill', d.color)
        .attr('opacity', 0.03)

      // For photo: create clip path and use image
      // For no photo: just show circle with initial
      if (photoUrl) {
        // Add clip path to defs with explicit center at 0,0
        const clipId = `clip-founder-${d.id}`
        svg!.select('defs')
          .append('clipPath')
          .attr('id', clipId)
          .append('circle')
          .attr('cx', 0)
          .attr('cy', 0)
          .attr('r', d.radius)

        // Photo clipped to circle
        g.append('image')
          .attr('href', photoUrl)
          .attr('width', d.radius * 2)
          .attr('height', d.radius * 2)
          .attr('x', -d.radius)
          .attr('y', -d.radius)
          .attr('clip-path', `url(#${clipId})`)
          .attr('preserveAspectRatio', 'xMidYMid slice')

        // Border ring around photo
        g.append('circle')
          .attr('class', 'founder-ring')
          .attr('r', d.radius)
          .attr('fill', 'none')
          .attr('stroke', d.color)
          .attr('stroke-width', d.familyId === currentFamilyId.value ? 2 : 1.5)
      } else {
        // Background circle with initial
        g.append('circle')
          .attr('class', 'founder-bg')
          .attr('r', d.radius)
          .attr('fill', isDark.value ? '#1a1a2e' : '#ffffff')
          .attr('stroke', d.color)
          .attr('stroke-width', d.familyId === currentFamilyId.value ? 2 : 1.5)

        g.append('text')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'central')
          .attr('font-size', d.radius * 0.8)
          .attr('font-weight', 'bold')
          .attr('fill', d.color)
          .text(d.person.firstName?.charAt(0) || '?')
      }

      // Family name label - positioned below the node
      const family = allFamilies.value.find(f => f.id === d.familyId)
      if (family) {
        g.append('text')
          .attr('class', 'family-name')
          .attr('text-anchor', 'middle')
          .attr('y', d.radius + 18)
          .attr('font-size', '11px')
          .attr('font-weight', '600')
          .attr('fill', isDark.value ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)')
          .style('font-family', "'Libre Baskerville', serif")
          .style('cursor', 'pointer')
          .text(formatFamilyName(family.name))
          .on('click', (event) => {
            event.stopPropagation()
            if (d.familyId !== currentFamilyId.value && onFamilySelect) {
              onFamilySelect(d.familyId)
            }
          })
      }
    })

    // Regular member nodes (including connectors - same style)
    nodeEnter.filter(d => !d.isFounder).each(function(d) {
      const g = d3.select(this)

      g.append('circle')
        .attr('class', 'member-circle')
        .attr('r', d.radius)
        .attr('fill', d.color)
        .attr('opacity', 0.8)

      // Hover effect - enlarge connector nodes to show they're clickable
      if (d.isConnector) {
        g.on('mouseenter', function() {
          d3.select(this).select('circle')
            .transition()
            .duration(150)
            .attr('r', d.radius * 2)
            .attr('opacity', 1)
        })
        .on('mouseleave', function() {
          d3.select(this).select('circle')
            .transition()
            .duration(150)
            .attr('r', d.radius)
            .attr('opacity', 0.8)
        })
      }

      g.append('title').text(getDisplayName(d.person))
    })

    // Update positions
    nodeSel.merge(nodeEnter)
      .attr('transform', d => `translate(${d.x || 0},${d.y || 0})`)

    nodeSel.exit().remove()
  }

  function clearAnimationTimers() {
    animationTimers.forEach(t => clearTimeout(t))
    animationTimers = []
  }

  function startOrganicAnimation() {
    if (!svg || !container.value) return

    clearAnimationTimers()
    revealedNodes.clear()

    // Initialize ALL member nodes at their founder's position (Gource-style bloom)
    // This makes them bloom outward when revealed
    for (const node of nodes) {
      if (node.isFounder) continue
      if (node.fx !== undefined) continue  // Skip fixed nodes (connectors)

      const founder = foundersMap.get(node.familyId)
      if (founder) {
        // Start at founder position - physics will spread them out
        node.x = founder.fx ?? founder.x ?? 0
        node.y = founder.fy ?? founder.y ?? 0
        // Small random offset to prevent all nodes stacking exactly
        node.x += (Math.random() - 0.5) * 2
        node.y += (Math.random() - 0.5) * 2
      }
    }

    // Find active family founder
    const activeFounder = nodes.find(n => n.isFounder && n.familyId === currentFamilyId.value)
    if (!activeFounder) return

    // Phase 1: Reveal active founder
    revealedNodes.add(activeFounder.id)

    // Phase 2: Reveal active family members one by one (rapid bloom)
    const activeMembers = nodes.filter(n => n.familyId === currentFamilyId.value && !n.isFounder)
    activeMembers.forEach((node, i) => {
      const timer = window.setTimeout(() => {
        revealedNodes.add(node.id)
      }, 100 + i * 30)  // Faster reveal for bloom effect
      animationTimers.push(timer)
    })

    // Phase 3: Reveal connected families one by one - physics pushes them outward
    const connectedFounders = nodes.filter(n => n.isFounder && n.familyId !== currentFamilyId.value)
    const phase3Start = 100 + activeMembers.length * 30 + 150

    connectedFounders.forEach((founder, i) => {
      const familyDelay = phase3Start + i * 400  // Stagger each family

      // Reveal founder - physics will push it outward from center
      const timer1 = window.setTimeout(() => {
        // Ensure founder starts at center when revealed
        founder.x = graphCenter.x + (Math.random() - 0.5) * 5
        founder.y = graphCenter.y + (Math.random() - 0.5) * 5
        revealedNodes.add(founder.id)

        // Kick the simulation to spread this founder
        if (simulation) {
          simulation.alpha(0.5).restart()
        }
      }, familyDelay)
      animationTimers.push(timer1)

      // Reveal family members - they bloom from wherever founder currently is
      const members = nodes.filter(n => n.familyId === founder.familyId && !n.isFounder)
      members.forEach((node, j) => {
        const timer2 = window.setTimeout(() => {
          // Position member at current founder position
          const founderX = founder.x ?? graphCenter.x
          const founderY = founder.y ?? graphCenter.y
          if (node.fx === undefined) {  // Only if not a fixed connector
            node.x = founderX + (Math.random() - 0.5) * 2
            node.y = founderY + (Math.random() - 0.5) * 2
          }
          revealedNodes.add(node.id)
        }, familyDelay + 150 + j * 30)
        animationTimers.push(timer2)
      })
    })

    // Start simulation with high energy for bloom effect
    if (simulation) {
      simulation.alpha(1).restart()  // Full energy for dramatic bloom
    }
  }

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

  function initialize() {
    buildGraph()
    createSvg()
    if (!svg) return

    // Create layer structure
    const mainGroup = svg.append('g').attr('class', 'main-group')
    mainGroup.append('g').attr('class', 'links')
    mainGroup.append('g').attr('class', 'nodes')

    initSimulation()
    setupZoom()
    startOrganicAnimation()
  }

  function cleanup() {
    clearAnimationTimers()
    if (simulation) {
      simulation.stop()
      simulation = null
    }
    if (container.value) {
      d3.select(container.value).select('svg').remove()
    }
    svg = null
    nodes = []
    links = []
    revealedNodes.clear()
  }

  function refresh() {
    cleanup()
    initialize()
  }

  // Update colors without re-rendering (for theme changes)
  function updateThemeColors() {
    if (!svg || !container.value) return

    const nodeColor = getNodeColor(isDark.value)
    const linkColor = getLinkColor(isDark.value)

    // Update background
    svg.style('background', isDark.value ? '#0a0a0f' : '#f0f4ff')

    // Update stars
    svg.select('g.stars').selectAll('circle')
      .attr('fill', isDark.value ? 'rgba(255,255,255,0.3)' : 'rgba(100,100,150,0.1)')

    // Update all node colors
    for (const node of nodes) {
      node.color = nodeColor
    }

    // Update links
    svg.select('g.main-group g.links').selectAll('line')
      .attr('stroke', linkColor)

    // Update node visuals
    const mainGroup = svg.select('g.main-group g.nodes')

    // Founder nodes
    mainGroup.selectAll<SVGGElement, PersonNode>('g.node')
      .each(function(d) {
        const g = d3.select(this)
        if (d.isFounder) {
          g.select('circle.atmosphere').attr('fill', nodeColor)
          g.select('circle.founder-ring').attr('stroke', nodeColor)
          g.select('circle.founder-bg')
            .attr('fill', isDark.value ? '#1a1a2e' : '#ffffff')
            .attr('stroke', nodeColor)
          // Update initial text (not family name)
          g.selectAll('text').each(function() {
            const text = d3.select(this)
            if (!text.classed('family-name')) {
              text.attr('fill', nodeColor)
            } else {
              text.attr('fill', isDark.value ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)')
            }
          })
        } else {
          g.select('circle.member-circle').attr('fill', nodeColor)
        }
      })
  }

  watch(isDark, () => updateThemeColors())

  // Incremental depth change - add/remove nodes without full re-render
  function changeDepth(newDepth: 1 | 2) {
    if (viewDepth.value === newDepth) return
    const oldDepth = viewDepth.value
    viewDepth.value = newDepth

    // Store current positions of existing nodes
    const existingPositions = new Map<number, { x: number; y: number }>()
    for (const node of nodes) {
      if (node.x !== undefined && node.y !== undefined) {
        existingPositions.set(node.id, { x: node.x, y: node.y })
      }
    }

    // Store which nodes were revealed
    const wasRevealed = new Set(revealedNodes)

    // Rebuild graph with new depth
    buildGraph()

    // Restore positions for nodes that existed before
    // New nodes start at their connected family's founder position
    for (const node of nodes) {
      const pos = existingPositions.get(node.id)
      if (pos) {
        node.x = pos.x
        node.y = pos.y
      } else {
        // New node - find parent family's founder position to spawn from
        const parentFamilyId = familyParentMap.get(node.familyId)
        let spawnX = graphCenter.x
        let spawnY = graphCenter.y

        if (parentFamilyId !== undefined) {
          // Find parent founder's current position
          const parentFounder = foundersMap.get(parentFamilyId)
          if (parentFounder) {
            const parentPos = existingPositions.get(parentFounder.id)
            if (parentPos) {
              spawnX = parentPos.x
              spawnY = parentPos.y
            }
          }
        }

        node.x = spawnX + (Math.random() - 0.5) * 5
        node.y = spawnY + (Math.random() - 0.5) * 5
      }
    }

    // Fix active founder at center
    const activeFounder = nodes.find(n => n.isFounder && n.familyId === currentFamilyId.value)
    if (activeFounder) {
      activeFounder.fx = graphCenter.x
      activeFounder.fy = graphCenter.y
    }

    // Update connector positions
    updateConnectorPositions()

    // Restore revealed state for existing nodes, reveal new nodes with animation
    revealedNodes.clear()
    const newNodes: PersonNode[] = []

    for (const node of nodes) {
      if (wasRevealed.has(node.id)) {
        revealedNodes.add(node.id)
      } else {
        newNodes.push(node)
      }
    }

    // Recreate simulation with updated nodes
    if (simulation) {
      simulation.stop()
    }

    // Recreate the gravity function with current centerX/centerY
    const centerX = graphCenter.x
    const centerY = graphCenter.y

    function gravityToFounder(alpha: number) {
      const memberStrength = 0.5
      const founderGravityStrength = 0.02

      for (const node of nodes) {
        if (node.fx !== undefined) continue

        // Connected founders: pull toward their parent family's founder
        if (node.isFounder && node.familyId !== currentFamilyId.value) {
          const parentFamilyId = familyParentMap.get(node.familyId)
          let targetX = centerX
          let targetY = centerY

          if (parentFamilyId !== undefined) {
            const parentFounder = foundersMap.get(parentFamilyId)
            if (parentFounder) {
              targetX = parentFounder.fx ?? parentFounder.x ?? centerX
              targetY = parentFounder.fy ?? parentFounder.y ?? centerY
            }
          }

          const dx = targetX - (node.x ?? 0)
          const dy = targetY - (node.y ?? 0)
          node.vx = (node.vx ?? 0) + dx * founderGravityStrength * alpha
          node.vy = (node.vy ?? 0) + dy * founderGravityStrength * alpha
          continue
        }

        if (!node.isFounder) {
          const founder = foundersMap.get(node.familyId)
          if (!founder) continue

          const targetX = founder.fx ?? founder.x ?? 0
          const targetY = founder.fy ?? founder.y ?? 0

          const dx = targetX - (node.x ?? 0)
          const dy = targetY - (node.y ?? 0)

          node.vx = (node.vx ?? 0) + dx * memberStrength * alpha
          node.vy = (node.vy ?? 0) + dy * memberStrength * alpha
        }
      }
    }

    // Set mass based on depth
    for (const node of nodes) {
      if (node.isFounder) {
        node.mass = node.depth === 1 ? 10 : 1
      } else {
        node.mass = 1
      }
    }

    simulation = d3.forceSimulation<PersonNode>(nodes)
      .force('gravity', gravityToFounder)
      .force('founderSpread', d3.forceManyBody<PersonNode>()
        .strength(d => {
          if (!d.isFounder) return 0
          return d.depth === 1 ? -80 : 0
        })
        .distanceMax(250)
      )
      .force('collision', d3.forceCollide<PersonNode>()
        .radius(d => d.radius)
        .strength(1)
        .iterations(4)
      )
      .alphaDecay(0.01)
      .velocityDecay(0.4)
      .on('tick', () => {
        updateConnectorPositions()
        render()
      })

    // Animate in new nodes (if expanding to depth 2)
    if (newDepth > oldDepth && newNodes.length > 0) {
      // Group new nodes by family
      const newByFamily = new Map<number, PersonNode[]>()
      for (const node of newNodes) {
        if (!newByFamily.has(node.familyId)) {
          newByFamily.set(node.familyId, [])
        }
        newByFamily.get(node.familyId)!.push(node)
      }

      // Reveal new families one by one
      let familyIndex = 0
      for (const [, familyNodes] of newByFamily) {
        const founder = familyNodes.find(n => n.isFounder)
        const members = familyNodes.filter(n => !n.isFounder)

        // Reveal founder first
        if (founder) {
          const timer1 = window.setTimeout(() => {
            revealedNodes.add(founder.id)
            if (simulation) simulation.alpha(0.3).restart()
          }, familyIndex * 300)
          animationTimers.push(timer1)
        }

        // Then reveal members
        members.forEach((node, j) => {
          const timer2 = window.setTimeout(() => {
            revealedNodes.add(node.id)
          }, familyIndex * 300 + 100 + j * 25)
          animationTimers.push(timer2)
        })

        familyIndex++
      }
    }

    // Start simulation
    simulation.alpha(0.5).restart()
  }

  function toggleDepth() {
    changeDepth(viewDepth.value === 1 ? 2 : 1)
  }

  function setDepth(depth: 1 | 2) {
    changeDepth(depth)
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
