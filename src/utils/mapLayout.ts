/**
 * Map layout utilities for positioning person nodes on the map view
 */

import * as d3 from 'd3'
import type L from 'leaflet'
import type { Person } from '../types'
import type { GeocodedLocation } from '../services/geocodingService'

// Node configuration
export const MAP_NODE_CONFIG = {
  // Compact (default) state
  compactSize: 24,           // Small circle diameter
  collisionRadius: 18,       // Collision detection radius

  // Expanded (hover) state
  expandedPicSize: 60,       // Enlarged circle on hover
  labelHeight: 22,           // Name label height

  // Legacy (for tree view compatibility)
  nodeWidth: 120,
  nodeHeight: 50,
  profilePicSize: 60,
}

export interface MapNode {
  person: Person
  x: number
  y: number
  isPinned: boolean
  lat?: number
  lng?: number
}

export interface MapLayoutResult {
  pinnedNodes: MapNode[]
  floatingNodes: MapNode[]
}

/**
 * Calculate layout for map view
 * Separates persons into pinned (with location) and floating (without location)
 */
export function calculateMapLayout(
  persons: Person[],
  geocodedLocations: Map<number, GeocodedLocation>,
  map: L.Map
): MapLayoutResult {
  const pinnedNodes: MapNode[] = []
  const floatingNodes: MapNode[] = []

  for (const person of persons) {
    if (!person.id) continue

    const geocoded = geocodedLocations.get(person.id)

    if (geocoded) {
      // Convert lat/lng to pixel position
      const point = map.latLngToContainerPoint([geocoded.lat, geocoded.lng])

      pinnedNodes.push({
        person,
        x: point.x,
        y: point.y,
        isPinned: true,
        lat: geocoded.lat,
        lng: geocoded.lng,
      })
    } else {
      // Will be positioned by physics simulation
      floatingNodes.push({
        person,
        x: 0,
        y: 0,
        isPinned: false,
      })
    }
  }

  return { pinnedNodes, floatingNodes }
}

/**
 * Update pinned node positions when map moves/zooms
 */
export function updatePinnedNodePositions(
  nodes: MapNode[],
  map: L.Map
): void {
  for (const node of nodes) {
    if (node.lat !== undefined && node.lng !== undefined) {
      const point = map.latLngToContainerPoint([node.lat, node.lng])
      node.x = point.x
      node.y = point.y
    }
  }
}

/**
 * D3 simulation node type
 */
interface SimulationNode extends d3.SimulationNodeDatum {
  person: Person
  x: number
  y: number
}

/**
 * Create D3 force simulation for floating nodes
 */
export function createFloatingSimulation(
  nodes: MapNode[],
  bounds: { width: number; height: number },
  onTick: () => void
): d3.Simulation<SimulationNode, undefined> {
  // Convert to simulation nodes
  const simNodes: SimulationNode[] = nodes.map(n => ({
    person: n.person,
    x: n.x || bounds.width / 2 + (Math.random() - 0.5) * 100,
    y: n.y || bounds.height - 100 + (Math.random() - 0.5) * 50,
  }))

  // Create simulation
  const simulation = d3.forceSimulation<SimulationNode>(simNodes)
    // Collision detection
    .force('collision', d3.forceCollide<SimulationNode>()
      .radius(MAP_NODE_CONFIG.collisionRadius)
      .strength(0.8)
    )
    // Weak centering force to keep nodes on screen
    .force('x', d3.forceX<SimulationNode>(bounds.width / 2).strength(0.02))
    // Keep floating nodes near bottom of screen
    .force('y', d3.forceY<SimulationNode>(bounds.height - 80).strength(0.05))
    // Slight repulsion between nodes
    .force('charge', d3.forceManyBody<SimulationNode>().strength(-30))
    .alphaDecay(0.02)
    .velocityDecay(0.3)

  // Update original nodes on tick
  simulation.on('tick', () => {
    for (let i = 0; i < nodes.length; i++) {
      // Clamp to bounds
      const x = Math.max(
        MAP_NODE_CONFIG.nodeWidth / 2,
        Math.min(bounds.width - MAP_NODE_CONFIG.nodeWidth / 2, simNodes[i].x)
      )
      const y = Math.max(
        MAP_NODE_CONFIG.nodeHeight / 2,
        Math.min(bounds.height - MAP_NODE_CONFIG.nodeHeight / 2, simNodes[i].y)
      )

      nodes[i].x = x
      nodes[i].y = y
      simNodes[i].x = x
      simNodes[i].y = y
    }
    onTick()
  })

  return simulation
}

/**
 * Initialize floating node positions at bottom of screen
 */
export function initializeFloatingNodePositions(
  nodes: MapNode[],
  bounds: { width: number; height: number }
): void {
  const spacing = Math.min(
    (bounds.width - 100) / Math.max(nodes.length, 1),
    MAP_NODE_CONFIG.nodeWidth + 20
  )

  const startX = (bounds.width - (nodes.length - 1) * spacing) / 2

  nodes.forEach((node, i) => {
    node.x = startX + i * spacing
    node.y = bounds.height - 80
  })
}

// ==================== FAMILY CLUSTERING ====================

import type { Relationship } from '../types'

export interface FamilyCluster {
  id: string
  patriarch: Person
  members: Person[]
  location: GeocodedLocation
}

export interface ClusteredMapNode extends MapNode {
  isClusterHead: boolean
  clusterMemberCount: number
  clusterId?: string
  generation?: number
}

/**
 * Cluster related people by location
 */
export function clusterByLocation(
  persons: Person[],
  geocodedLocations: Map<number, GeocodedLocation>,
  relationships: Relationship[]
): { clusters: FamilyCluster[]; singleNodes: Person[] } {
  // Group persons by location (same lat/lng with small tolerance)
  const locationGroups = new Map<string, Person[]>()

  for (const person of persons) {
    const geo = geocodedLocations.get(person.id!)
    if (!geo) continue

    // Use 4 decimal places (~11m precision) for grouping
    const key = `${geo.lat.toFixed(4)},${geo.lng.toFixed(4)}`
    if (!locationGroups.has(key)) {
      locationGroups.set(key, [])
    }
    locationGroups.get(key)!.push(person)
  }

  const clusters: FamilyCluster[] = []
  const singleNodes: Person[] = []

  for (const [, members] of locationGroups) {
    if (members.length === 1) {
      singleNodes.push(members[0])
      continue
    }

    // Verify members are related
    const relatedMembers = filterRelatedMembers(members, relationships)
    if (relatedMembers.length <= 1) {
      // Not related, treat as individual nodes
      singleNodes.push(...members)
      continue
    }

    // Find patriarch
    const patriarch = findPatriarch(relatedMembers, relationships)

    clusters.push({
      id: `cluster-${patriarch.id}`,
      patriarch,
      members: relatedMembers,
      location: geocodedLocations.get(patriarch.id!)!,
    })
  }

  return { clusters, singleNodes }
}

/**
 * Filter to only keep members who have relationships with each other
 */
function filterRelatedMembers(members: Person[], relationships: Relationship[]): Person[] {
  const memberIds = new Set(members.map(m => m.id))

  return members.filter(member => {
    return relationships.some(rel => {
      const involves = rel.personId1 === member.id || rel.personId2 === member.id
      const otherPerson = rel.personId1 === member.id ? rel.personId2 : rel.personId1
      return involves && memberIds.has(otherPerson)
    })
  })
}

/**
 * Find the patriarch (oldest ancestor) in a group
 */
function findPatriarch(members: Person[], relationships: Relationship[]): Person {
  const memberIds = new Set(members.map(m => m.id))

  // Find members who have no parents within this group
  const roots = members.filter(member => {
    const hasParentInGroup = relationships.some(rel => {
      // rel.type 'parent' means personId1 is parent of personId2
      if (rel.type === 'parent' && rel.personId2 === member.id) {
        return memberIds.has(rel.personId1)
      }
      // rel.type 'child' means personId1 is child of personId2
      if (rel.type === 'child' && rel.personId1 === member.id) {
        return memberIds.has(rel.personId2)
      }
      return false
    })

    return !hasParentInGroup
  })

  if (roots.length > 0) {
    // Prefer oldest by birthDate
    return roots.sort((a, b) => {
      if (!a.birthDate) return 1
      if (!b.birthDate) return -1
      return a.birthDate.localeCompare(b.birthDate)
    })[0]
  }

  // Fallback: oldest by birthDate
  return members.sort((a, b) => {
    if (!a.birthDate) return 1
    if (!b.birthDate) return -1
    return a.birthDate.localeCompare(b.birthDate)
  })[0]
}

/**
 * Build family hierarchy tree for a cluster
 */
export interface HierarchyNode {
  person: Person
  children: HierarchyNode[]
  generation: number
}

export function buildFamilyHierarchy(
  patriarch: Person,
  members: Person[],
  relationships: Relationship[]
): HierarchyNode {
  const memberIds = new Set(members.map(m => m.id))

  const buildNode = (person: Person, generation: number): HierarchyNode => {
    // Find children of this person who are in the cluster
    const childIds = relationships
      .filter(rel => {
        if (rel.type === 'parent' && rel.personId1 === person.id) {
          return memberIds.has(rel.personId2)
        }
        if (rel.type === 'child' && rel.personId2 === person.id) {
          return memberIds.has(rel.personId1)
        }
        return false
      })
      .map(rel => rel.type === 'parent' ? rel.personId2 : rel.personId1)

    const children = members
      .filter(m => childIds.includes(m.id!))
      .map(child => buildNode(child, generation + 1))

    return { person, children, generation }
  }

  return buildNode(patriarch, 0)
}

// ==================== HELPER FUNCTIONS ====================

/**
 * Get initials from a person's name
 */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.substring(0, 2).toUpperCase()
}

/**
 * Generate a consistent color from a name
 */
export function getInitialsColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  const hue = Math.abs(hash) % 360
  return `hsl(${hue}, 45%, 45%)`
}
