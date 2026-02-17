import { ref, Ref } from 'vue'
import * as d3 from 'd3'
import L from 'leaflet'
import type { Person, Relationship } from '../types'
import { getDisplayName } from '../types'
import { type GeocodedLocation } from '../services/geocodingService'
import {
  MAP_NODE_CONFIG,
  updatePinnedNodePositions,
  clusterByLocation,
  getInitials,
  getInitialsColor,
  type MapNode,
  type ClusteredMapNode,
  type FamilyCluster,
} from '../utils/mapLayout'

export interface MapRendererOptions {
  mapContainer: Ref<HTMLDivElement | null>
  allPersons: Ref<Person[]>
  allRelationships: Ref<Relationship[]>
  profilePictures: Ref<Map<number, string>>
  isDark: Ref<boolean>
  geocodedLocations: Ref<Map<number, GeocodedLocation>>
  geocodePersons: (persons: Person[]) => Promise<void>
  calculateBounds: () => L.LatLngBoundsExpression | [number, number][] | null
  setMapInstance: (map: L.Map | null) => void
  onNodeClick: (personId: number) => void
}

export function useMapRenderer(options: MapRendererOptions) {
  const {
    mapContainer,
    allPersons,
    allRelationships,
    profilePictures,
    isDark,
    geocodedLocations,
    geocodePersons,
    calculateBounds,
    setMapInstance,
    onNodeClick,
  } = options

  // Map state
  let leafletMap: L.Map | null = null
  let currentTileLayer: L.TileLayer | null = null
  let mapSvg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null = null
  let mapNodesGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
  let mapLinksGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
  let pointerLinesGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let floatingSimulation: d3.Simulation<any, undefined> | null = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let clusterSimulation: d3.Simulation<any, undefined> | null = null
  let pinnedNodes: ClusteredMapNode[] = []
  let floatingNodes: MapNode[] = []
  let familyClusters: FamilyCluster[] = []
  const expandedClusterId = ref<string | null>(null)

  // Expanded cluster state - for moving with map
  let expandedPatriarchNode: ClusteredMapNode | null = null
  let expandedMemberNodes: MapNode[] = []

  /**
   * Initialize the Leaflet map and render persons with D3/SVG overlay
   */
  const initialize = async () => {
    if (!mapContainer.value) return

    console.log('[Map] ===== INITIALIZE (new code v2) =====')

    // Geocode all persons with residence locations
    await geocodePersons(allPersons.value)

    // Create Leaflet map with scroll zoom disabled (we'll handle it manually)
    leafletMap = L.map(mapContainer.value, {
      center: [45, 15], // Default center (Europe)
      zoom: 5,
      zoomControl: false,
      scrollWheelZoom: false, // Disable default scroll zoom
      zoomAnimation: false, // Disable zoom animation for snappier feel
    })

    // Custom scroll zoom handler - faster response
    let lastWheelTime = 0
    const WHEEL_COOLDOWN = 50 // Minimum ms between zooms

    mapContainer.value.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault()

      const now = Date.now()
      if (now - lastWheelTime < WHEEL_COOLDOWN) return
      lastWheelTime = now

      // Get mouse position for zoom centering
      const rect = mapContainer.value!.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      const mousePoint = L.point(mouseX, mouseY)
      const mouseLatLng = leafletMap!.containerPointToLatLng(mousePoint)

      // Zoom in or out based on scroll direction
      const currentZoom = leafletMap!.getZoom()
      const zoomDelta = e.deltaY > 0 ? -1 : 1
      const newZoom = Math.max(2, Math.min(18, currentZoom + zoomDelta))

      if (newZoom !== currentZoom) {
        leafletMap!.setZoomAround(mouseLatLng, newZoom, { animate: false })
      }
    }, { passive: false })

    // Add CartoDB tiles (light or dark based on theme)
    const tileUrl = isDark.value
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

    currentTileLayer = L.tileLayer(tileUrl, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 19,
      keepBuffer: 4,
    }).addTo(leafletMap)

    // Create SVG overlay for D3 rendering
    createMapSvgOverlay()

    // Calculate clusters and single nodes
    const { clusters, singleNodes } = clusterByLocation(
      allPersons.value,
      geocodedLocations.value,
      allRelationships.value
    )
    familyClusters = clusters

    // Create pinned nodes: cluster heads + single nodes
    pinnedNodes = []

    // Add cluster heads
    for (const cluster of clusters) {
      const geo = geocodedLocations.value.get(cluster.patriarch.id!)
      if (!geo) continue

      const point = leafletMap.latLngToContainerPoint([geo.lat, geo.lng])
      pinnedNodes.push({
        person: cluster.patriarch,
        x: point.x,
        y: point.y,
        isPinned: true,
        lat: geo.lat,
        lng: geo.lng,
        isClusterHead: true,
        clusterMemberCount: cluster.members.length,
        clusterId: cluster.id,
      })
    }

    // Add single nodes (not part of any cluster)
    for (const person of singleNodes) {
      const geo = geocodedLocations.value.get(person.id!)
      if (!geo) continue

      const point = leafletMap.latLngToContainerPoint([geo.lat, geo.lng])
      pinnedNodes.push({
        person,
        x: point.x,
        y: point.y,
        isPinned: true,
        lat: geo.lat,
        lng: geo.lng,
        isClusterHead: false,
        clusterMemberCount: 0,
      })
    }

    floatingNodes = [] // No floating nodes initially

    // Initial render — spread overlapping nodes then draw
    spreadOverlappingNodes()
    renderMapNodes()

    // Update node positions when map moves/zooms
    leafletMap.on('move', updateMapNodePositions)
    leafletMap.on('zoom', updateMapNodePositions)

    // Handle background click to collapse clusters
    mapContainer.value.addEventListener('click', handleMapBackgroundClick)

    // Fit bounds to geocoded locations
    const bounds = calculateBounds()
    if (bounds) {
      if (Array.isArray(bounds) && bounds.length === 1) {
        // Single point - center on it
        leafletMap.setView(bounds[0] as [number, number], 10)
      } else {
        leafletMap.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [50, 50] })
      }
    }

    setMapInstance(leafletMap)
  }

  /**
   * Create SVG overlay on top of the Leaflet map
   */
  const createMapSvgOverlay = () => {
    if (!mapContainer.value) return

    // Create SVG element that covers the map
    mapSvg = d3.select(mapContainer.value)
      .append('svg')
      .attr('class', 'map-svg-overlay')
      .style('position', 'absolute')
      .style('top', '0')
      .style('left', '0')
      .style('width', '100%')
      .style('height', '100%')
      .style('pointer-events', 'none') // Allow map interaction through SVG
      .style('z-index', '1000')

    pointerLinesGroup = mapSvg.append('g').attr('class', 'pointer-lines')
    mapNodesGroup = mapSvg.append('g').attr('class', 'map-nodes')
  }

  /**
   * Spread overlapping pinned nodes radially at higher zoom levels,
   * drawing pointer lines back to the actual geographic pin location.
   */
  const spreadOverlappingNodes = () => {
    // Clear existing pointer lines
    if (pointerLinesGroup) pointerLinesGroup.selectAll('*').remove()

    if (!leafletMap) return

    const zoom = leafletMap.getZoom()
    const MIN_SPREAD_ZOOM = 7

    // Below min zoom, nodes stay stacked — no spreading
    if (zoom < MIN_SPREAD_ZOOM) return

    // Group pinned nodes by lat/lng (4-decimal precision, same as clustering)
    const locationGroups = new Map<string, ClusteredMapNode[]>()
    for (const node of pinnedNodes) {
      if (node.lat === undefined || node.lng === undefined) continue
      // Skip nodes in the currently expanded cluster
      if (expandedClusterId.value && node.clusterId === expandedClusterId.value) continue

      const key = `${node.lat.toFixed(4)},${node.lng.toFixed(4)}`
      if (!locationGroups.has(key)) locationGroups.set(key, [])
      locationGroups.get(key)!.push(node)
    }

    for (const [, group] of locationGroups) {
      if (group.length < 2) continue

      // Center = the shared geo position (all have same pixel pos after updatePinnedNodePositions)
      const centerX = group[0].x
      const centerY = group[0].y

      // Spread radius grows with zoom level
      const zoomFactor = zoom - MIN_SPREAD_ZOOM + 1
      const spreadRadius = 18 + zoomFactor * 6

      // Arrange nodes in a circle around center
      const angleStep = (2 * Math.PI) / group.length
      for (let i = 0; i < group.length; i++) {
        const angle = angleStep * i - Math.PI / 2 // Start from top
        group[i].x = centerX + Math.cos(angle) * spreadRadius
        group[i].y = centerY + Math.sin(angle) * spreadRadius

        // Draw dashed pointer line from spread node to actual location
        if (pointerLinesGroup) {
          pointerLinesGroup.append('line')
            .attr('x1', group[i].x)
            .attr('y1', group[i].y)
            .attr('x2', centerX)
            .attr('y2', centerY)
            .attr('stroke', 'var(--text-secondary, #999)')
            .attr('stroke-width', 1)
            .attr('stroke-dasharray', '3,2')
            .attr('opacity', 0.5)
        }
      }

      // Small pin dot at the actual geographic location
      if (pointerLinesGroup) {
        pointerLinesGroup.append('circle')
          .attr('cx', centerX)
          .attr('cy', centerY)
          .attr('r', 3)
          .attr('fill', 'var(--accent-bg, #e74c3c)')
          .attr('opacity', 0.8)
      }
    }
  }

  /**
   * Update pinned node positions when map moves/zooms
   */
  const updateMapNodePositions = () => {
    if (!leafletMap) return

    // If we have an expanded cluster, track the patriarch's movement
    let oldPatriarchPos = { x: 0, y: 0 }
    if (expandedPatriarchNode) {
      oldPatriarchPos = { x: expandedPatriarchNode.x, y: expandedPatriarchNode.y }
    }

    // Update pinned nodes to follow their coordinates
    updatePinnedNodePositions(pinnedNodes, leafletMap)

    // Spread overlapping nodes at higher zoom levels
    spreadOverlappingNodes()

    // If we have an expanded cluster, move floating nodes with the patriarch
    if (expandedPatriarchNode && expandedMemberNodes.length > 0) {
      const deltaX = expandedPatriarchNode.x - oldPatriarchPos.x
      const deltaY = expandedPatriarchNode.y - oldPatriarchPos.y

      // Apply delta to all floating nodes
      for (const node of floatingNodes) {
        node.x += deltaX
        node.y += deltaY
      }

      // Also update the simulation node references
      for (const node of expandedMemberNodes) {
        node.x += deltaX
        node.y += deltaY
      }

      // Update the radial force center if simulation is still running
      if (clusterSimulation) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const radialForce = clusterSimulation.force('radial') as any
        if (radialForce && radialForce.x && radialForce.y) {
          radialForce.x(expandedPatriarchNode.x)
          radialForce.y(expandedPatriarchNode.y)
          clusterSimulation.alpha(0.1).restart()
        }
      }

      // Update connection lines
      updateClusterLinks(expandedMemberNodes, expandedPatriarchNode)
    }

    // Re-render nodes
    renderMapNodes()
  }

  /**
   * Render all map nodes using D3 - compact display with hover expansion
   */
  const renderMapNodes = () => {
    if (!mapNodesGroup) return

    // Convert all nodes to ClusteredMapNode format
    const allNodes: ClusteredMapNode[] = [
      ...pinnedNodes,
      ...floatingNodes.map(n => ({
        ...n,
        isClusterHead: false,
        clusterMemberCount: 0,
      }))
    ]
    const size = MAP_NODE_CONFIG.compactSize

    // Bind data
    const nodeSelection = mapNodesGroup
      .selectAll<SVGGElement, ClusteredMapNode>('g.map-node')
      .data(allNodes, d => d.person.id?.toString() || '')

    // Exit
    nodeSelection.exit().remove()

    // Enter - create compact nodes
    const nodeEnter = nodeSelection.enter()
      .append('g')
      .attr('class', 'map-node')
      .style('cursor', 'pointer')
      .style('pointer-events', 'all')
      .on('click', (event, d) => handleMapNodeClick(event, d))
      .on('mouseenter', handleNodeHoverEnter)
      .on('mouseleave', handleNodeHoverLeave)

    // Create node content for each
    nodeEnter.each(function(d) {
      const g = d3.select(this)
      const picUrl = d.person.id ? profilePictures.value.get(d.person.id) : undefined

      if (picUrl) {
        // Profile picture with circular clip
        const clipId = `map-clip-${d.person.id}`
        g.append('clipPath')
          .attr('id', clipId)
          .append('circle')
          .attr('class', 'clip-circle')
          .attr('cx', 0)
          .attr('cy', 0)
          .attr('r', size / 2)

        g.append('image')
          .attr('class', 'profile-pic')
          .attr('x', -size / 2)
          .attr('y', -size / 2)
          .attr('width', size)
          .attr('height', size)
          .attr('href', picUrl)
          .attr('clip-path', `url(#${clipId})`)
          .attr('preserveAspectRatio', 'xMidYMid slice')

        // Border circle
        g.append('circle')
          .attr('class', 'pic-border')
          .attr('r', size / 2)
          .attr('fill', 'none')
          .attr('stroke', 'var(--graph-arrow)')
          .attr('stroke-width', 2)
      } else {
        // Initials circle fallback
        g.append('circle')
          .attr('class', 'initials-circle')
          .attr('r', size / 2)
          .attr('fill', getInitialsColor(getDisplayName(d.person)))
          .attr('stroke', 'var(--graph-arrow)')
          .attr('stroke-width', 2)

        g.append('text')
          .attr('class', 'initials-text')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'middle')
          .attr('font-size', size * 0.4)
          .attr('fill', 'white')
          .attr('font-weight', '600')
          .attr('font-family', 'Inter, system-ui, sans-serif')
          .text(getInitials(getDisplayName(d.person)))
      }

      // Cluster badge (if this is a cluster head)
      if (d.isClusterHead && d.clusterMemberCount > 1) {
        const badgeG = g.append('g')
          .attr('class', 'cluster-badge')
          .attr('transform', `translate(${size / 2 - 2}, ${-size / 2 + 2})`)

        badgeG.append('circle')
          .attr('r', 8)
          .attr('fill', 'var(--accent-bg)')
          .attr('stroke', 'white')
          .attr('stroke-width', 1.5)

        badgeG.append('text')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'middle')
          .attr('font-size', 9)
          .attr('fill', 'white')
          .attr('font-weight', '600')
          .text(`+${d.clusterMemberCount - 1}`)
      }

      // Name label (hidden by default, shown on hover)
      const labelG = g.append('g')
        .attr('class', 'name-label')
        .attr('opacity', 0)
        .attr('transform', `translate(${size / 2 + 6}, 0)`)

      // Label background - semi-transparent
      labelG.append('rect')
        .attr('class', 'label-bg')
        .attr('x', 0)
        .attr('y', -MAP_NODE_CONFIG.labelHeight / 2)
        .attr('height', MAP_NODE_CONFIG.labelHeight)
        .attr('rx', 3)
        .attr('fill', 'rgba(255, 255, 255, 0.85)')
        .attr('stroke', 'rgba(0, 0, 0, 0.2)')
        .attr('stroke-width', 1)

      // Label text - black
      labelG.append('text')
        .attr('class', 'label-text')
        .attr('x', 8)
        .attr('y', 0)
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 11)
        .attr('font-weight', '500')
        .attr('font-family', 'Inter, system-ui, sans-serif')
        .attr('fill', '#000000')
        .text(getDisplayName(d.person))
    })

    // Measure text and set label rect width (after elements are in DOM)
    nodeEnter.each(function() {
      const g = d3.select(this)
      const textEl = g.select('.name-label .label-text').node() as SVGTextElement
      if (textEl) {
        const textWidth = textEl.getComputedTextLength()
        g.select('.name-label .label-bg').attr('width', textWidth + 16)
      }
    })

    // Tooltip
    nodeEnter.append('title')
      .text(d => d.person.residenceLocation
        ? `${getDisplayName(d.person)}\n${d.person.residenceLocation}`
        : getDisplayName(d.person)
      )

    // Update all (enter + existing)
    const nodeUpdate = nodeEnter.merge(nodeSelection)

    // Update positions
    nodeUpdate.attr('transform', d => `translate(${d.x}, ${d.y})`)
  }

  /**
   * Handle hover enter - expand node
   */
  const handleNodeHoverEnter = function(this: SVGGElement, _event: MouseEvent, _d: ClusteredMapNode) {
    // Skip hover behavior if this node is part of expanded cluster
    if (expandedClusterId.value) {
      const allClusterIds = expandedPatriarchNode
        ? [expandedPatriarchNode.person.id, ...expandedMemberNodes.map(n => n.person.id)]
        : []
      if (allClusterIds.includes(_d.person.id)) {
        return // Don't apply hover effects to expanded nodes
      }
    }

    const g = d3.select(this)
    const expandedSize = MAP_NODE_CONFIG.expandedPicSize

    // Bring to front
    this.parentNode?.appendChild(this)

    // Expand profile pic / initials circle
    g.select('image.profile-pic')
      .transition()
      .duration(150)
      .attr('width', expandedSize)
      .attr('height', expandedSize)
      .attr('x', -expandedSize / 2)
      .attr('y', -expandedSize / 2)

    g.select('clipPath .clip-circle')
      .transition()
      .duration(150)
      .attr('r', expandedSize / 2)

    g.select('circle.pic-border')
      .transition()
      .duration(150)
      .attr('r', expandedSize / 2)

    g.select('circle.initials-circle')
      .transition()
      .duration(150)
      .attr('r', expandedSize / 2)

    g.select('text.initials-text')
      .transition()
      .duration(150)
      .attr('font-size', expandedSize * 0.35)

    // Move badge
    g.select('g.cluster-badge')
      .transition()
      .duration(150)
      .attr('transform', `translate(${expandedSize / 2 - 2}, ${-expandedSize / 2 + 2})`)

    // Show name label
    g.select('g.name-label')
      .transition()
      .duration(150)
      .attr('opacity', 1)
      .attr('transform', `translate(${expandedSize / 2 + 8}, 0)`)
  }

  /**
   * Handle hover leave - collapse node
   */
  const handleNodeHoverLeave = function(this: SVGGElement, _event: MouseEvent, _d: ClusteredMapNode) {
    // Skip hover behavior if this node is part of expanded cluster
    if (expandedClusterId.value) {
      const allClusterIds = expandedPatriarchNode
        ? [expandedPatriarchNode.person.id, ...expandedMemberNodes.map(n => n.person.id)]
        : []
      if (allClusterIds.includes(_d.person.id)) {
        return // Don't shrink expanded nodes on hover leave
      }
    }

    const g = d3.select(this)
    const compactSize = MAP_NODE_CONFIG.compactSize

    // Shrink profile pic / initials circle
    g.select('image.profile-pic')
      .transition()
      .duration(150)
      .attr('width', compactSize)
      .attr('height', compactSize)
      .attr('x', -compactSize / 2)
      .attr('y', -compactSize / 2)

    g.select('clipPath .clip-circle')
      .transition()
      .duration(150)
      .attr('r', compactSize / 2)

    g.select('circle.pic-border')
      .transition()
      .duration(150)
      .attr('r', compactSize / 2)

    g.select('circle.initials-circle')
      .transition()
      .duration(150)
      .attr('r', compactSize / 2)

    g.select('text.initials-text')
      .transition()
      .duration(150)
      .attr('font-size', compactSize * 0.4)

    // Move badge back
    g.select('g.cluster-badge')
      .transition()
      .duration(150)
      .attr('transform', `translate(${compactSize / 2 - 2}, ${-compactSize / 2 + 2})`)

    // Hide name label
    g.select('g.name-label')
      .transition()
      .duration(150)
      .attr('opacity', 0)
      .attr('transform', `translate(${compactSize / 2 + 6}, 0)`)
  }

  /**
   * Handle map node click
   */
  const handleMapNodeClick = (event: MouseEvent, d: ClusteredMapNode) => {
    event.stopPropagation()

    console.log('[Map] Node clicked:', getDisplayName(d.person), 'isClusterHead:', d.isClusterHead, 'clusterId:', d.clusterId, 'clusterMemberCount:', d.clusterMemberCount)

    // Always open person panel for any node
    onNodeClick(d.person.id!)

    if (d.isClusterHead && d.clusterId) {
      // Toggle cluster expansion
      const cluster = familyClusters.find(c => c.id === d.clusterId)
      console.log('[Map] Found cluster:', cluster ? `${cluster.members.length} members` : 'NOT FOUND', 'familyClusters count:', familyClusters.length)
      if (cluster) {
        if (expandedClusterId.value === d.clusterId) {
          collapseCluster()
        } else {
          if (expandedClusterId.value) {
            collapseCluster()
          }
          expandCluster(cluster, d)
        }
      }
    }
  }

  /**
   * Expand a family cluster — radial spread around the location pin
   */
  const expandCluster = (cluster: FamilyCluster, patriarchNode: ClusteredMapNode) => {
    expandedClusterId.value = cluster.id

    console.log('[Map] expandCluster called, patriarch:', getDisplayName(cluster.patriarch), 'members:', cluster.members.length)

    // All members except patriarch (who stays at center as pinned node)
    const memberNodes: MapNode[] = []
    for (const member of cluster.members) {
      if (member.id === cluster.patriarch.id) continue
      memberNodes.push({
        person: member,
        x: patriarchNode.x,
        y: patriarchNode.y,
        isPinned: false,
      })
    }

    console.log('[Map] Created', memberNodes.length, 'member nodes at position', patriarchNode.x.toFixed(0), patriarchNode.y.toFixed(0))

    if (memberNodes.length === 0) return

    // Store references for map movement updates
    expandedPatriarchNode = patriarchNode
    expandedMemberNodes = memberNodes

    // Add to floating nodes
    floatingNodes.push(...memberNodes)

    // Initialize lines group
    if (!mapLinksGroup && mapSvg) {
      mapLinksGroup = mapSvg.insert('g', '.map-nodes')
        .attr('class', 'map-links')
    }

    // Radial layout — spread members in a circle around patriarch
    const radius = 70 + memberNodes.length * 12

    // Give each node a small initial offset so forceRadial knows which direction to push
    const angleStep = (2 * Math.PI) / memberNodes.length
    for (let i = 0; i < memberNodes.length; i++) {
      const angle = angleStep * i - Math.PI / 2
      memberNodes[i].x = patriarchNode.x + Math.cos(angle) * 10
      memberNodes[i].y = patriarchNode.y + Math.sin(angle) * 10
    }

    const floatingStartIdx = floatingNodes.length - memberNodes.length

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clusterSimulation = d3.forceSimulation(memberNodes as any)
      .force('collision', d3.forceCollide(MAP_NODE_CONFIG.expandedPicSize / 2 + 10).strength(1))
      .force('radial', d3.forceRadial(
        radius,
        patriarchNode.x,
        patriarchNode.y
      ).strength(0.8))
      .alphaDecay(0.03)
      .velocityDecay(0.4)
      .on('tick', () => {
        // Sync positions back to floatingNodes
        memberNodes.forEach((node, i) => {
          const floatingIdx = floatingStartIdx + i
          if (floatingNodes[floatingIdx]) {
            floatingNodes[floatingIdx].x = node.x
            floatingNodes[floatingIdx].y = node.y
          }
        })

        renderMapNodes()
        updateClusterLinks(memberNodes, patriarchNode)
      })

    // Initial render with expanded state
    renderMapNodes()

    // Expand all cluster nodes (patriarch and members) after render
    expandClusterNodes(patriarchNode, memberNodes)
  }

  /**
   * Expand all nodes in the cluster visually
   */
  const expandClusterNodes = (patriarchNode: ClusteredMapNode, memberNodes: MapNode[]) => {
    if (!mapNodesGroup) return

    const expandedSize = MAP_NODE_CONFIG.expandedPicSize
    const allClusterIds = [patriarchNode.person.id, ...memberNodes.map(n => n.person.id)]

    // Expand each node in the cluster
    mapNodesGroup.selectAll<SVGGElement, ClusteredMapNode>('g.map-node')
      .filter(d => allClusterIds.includes(d.person.id))
      .each(function() {
        const g = d3.select(this)

        // Bring to front
        this.parentNode?.appendChild(this)

        // Expand profile pic / initials circle
        g.select('image.profile-pic')
          .transition()
          .duration(200)
          .attr('width', expandedSize)
          .attr('height', expandedSize)
          .attr('x', -expandedSize / 2)
          .attr('y', -expandedSize / 2)

        g.select('clipPath .clip-circle')
          .transition()
          .duration(200)
          .attr('r', expandedSize / 2)

        g.select('circle.pic-border')
          .transition()
          .duration(200)
          .attr('r', expandedSize / 2)

        g.select('circle.initials-circle')
          .transition()
          .duration(200)
          .attr('r', expandedSize / 2)

        g.select('text.initials-text')
          .transition()
          .duration(200)
          .attr('font-size', expandedSize * 0.35)

        // Hide badge when expanded
        g.select('g.cluster-badge')
          .transition()
          .duration(200)
          .attr('opacity', 0)

        // Show name label - LEFT for patriarch, RIGHT for everyone else
        const labelG = g.select('g.name-label')
        if (labelG.node()) {
          const textEl = labelG.select('.label-text').node() as SVGTextElement
          const textWidth = textEl ? textEl.getComputedTextLength() + 16 : 80
          const isPatriarchNode = d3.select(this).datum() as ClusteredMapNode
          const isPatriarch = isPatriarchNode?.person?.id === patriarchNode.person.id

          if (isPatriarch) {
            // Patriarch label on LEFT
            labelG
              .transition()
              .duration(200)
              .attr('opacity', 1)
              .attr('transform', `translate(${-expandedSize / 2 - textWidth - 8}, 0)`)
          } else {
            // Everyone else label on RIGHT
            labelG
              .transition()
              .duration(200)
              .attr('opacity', 1)
              .attr('transform', `translate(${expandedSize / 2 + 8}, 0)`)
          }
        }
      })
  }

  /**
   * Draw pointer lines from each expanded member to the center location pin
   */
  const updateClusterLinks = (
    memberNodes: MapNode[],
    patriarchNode: ClusteredMapNode
  ) => {
    if (!mapLinksGroup) return

    mapLinksGroup.selectAll('*').remove()

    const cx = patriarchNode.x
    const cy = patriarchNode.y

    // Dashed pointer line from each member back to center
    for (const node of memberNodes) {
      mapLinksGroup.append('line')
        .attr('x1', node.x)
        .attr('y1', node.y)
        .attr('x2', cx)
        .attr('y2', cy)
        .attr('stroke', 'var(--text-secondary, #999)')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '4,3')
        .attr('opacity', 0.45)
    }

    // Small pin dot at the actual geographic location
    mapLinksGroup.append('circle')
      .attr('cx', cx)
      .attr('cy', cy)
      .attr('r', 4)
      .attr('fill', 'var(--accent-bg, #e74c3c)')
      .attr('stroke', 'white')
      .attr('stroke-width', 1.5)
      .attr('opacity', 0.9)
  }

  /**
   * Collapse expanded cluster
   */
  const collapseCluster = () => {
    // Shrink cluster nodes back to compact size before removing
    if (mapNodesGroup && expandedPatriarchNode) {
      const compactSize = MAP_NODE_CONFIG.compactSize
      const allClusterIds = [expandedPatriarchNode.person.id, ...expandedMemberNodes.map(n => n.person.id)]

      mapNodesGroup.selectAll<SVGGElement, ClusteredMapNode>('g.map-node')
        .filter(d => allClusterIds.includes(d.person.id))
        .each(function() {
          const g = d3.select(this)

          // Shrink profile pic / initials circle
          g.select('image.profile-pic')
            .transition()
            .duration(150)
            .attr('width', compactSize)
            .attr('height', compactSize)
            .attr('x', -compactSize / 2)
            .attr('y', -compactSize / 2)

          g.select('clipPath .clip-circle')
            .transition()
            .duration(150)
            .attr('r', compactSize / 2)

          g.select('circle.pic-border')
            .transition()
            .duration(150)
            .attr('r', compactSize / 2)

          g.select('circle.initials-circle')
            .transition()
            .duration(150)
            .attr('r', compactSize / 2)

          g.select('text.initials-text')
            .transition()
            .duration(150)
            .attr('font-size', compactSize * 0.4)

          // Show badge again when collapsed
          g.select('g.cluster-badge')
            .transition()
            .duration(150)
            .attr('opacity', 1)
            .attr('transform', `translate(${compactSize / 2 - 2}, ${-compactSize / 2 + 2})`)

          // Hide name label
          g.select('g.name-label')
            .transition()
            .duration(150)
            .attr('opacity', 0)
            .attr('transform', `translate(${compactSize / 2 + 6}, 0)`)
        })
    }

    expandedClusterId.value = null

    // Clear expanded state
    expandedPatriarchNode = null
    expandedMemberNodes = []

    // Stop simulation
    if (clusterSimulation) {
      clusterSimulation.stop()
      clusterSimulation = null
    }

    // Clear floating nodes (expanded members)
    floatingNodes = []

    // Clear all cluster visuals (lines, arcs, background overlay)
    if (mapLinksGroup) {
      mapLinksGroup.selectAll('*').remove()
    }

    renderMapNodes()
  }

  /**
   * Handle background click to collapse clusters
   */
  const handleMapBackgroundClick = () => {
    if (expandedClusterId.value) {
      collapseCluster()
    }
  }

  /**
   * Cleanup map and related resources
   */
  const cleanup = () => {
    // Stop simulations
    if (floatingSimulation) {
      floatingSimulation.stop()
      floatingSimulation = null
    }
    if (clusterSimulation) {
      clusterSimulation.stop()
      clusterSimulation = null
    }

    // Clear state
    pinnedNodes = []
    floatingNodes = []
    familyClusters = []
    expandedClusterId.value = null

    // Remove SVG overlay
    if (mapSvg) {
      mapSvg.remove()
      mapSvg = null
      mapNodesGroup = null
      mapLinksGroup = null
      pointerLinesGroup = null
    }

    // Remove Leaflet map
    if (leafletMap) {
      leafletMap.remove()
      leafletMap = null
      setMapInstance(null)
    }
  }

  /**
   * Update map tiles when theme changes
   */
  const updateThemeTiles = (dark: boolean) => {
    if (!leafletMap || !currentTileLayer) return

    // Remove old tile layer
    leafletMap.removeLayer(currentTileLayer)

    // Add new tile layer based on theme
    const tileUrl = dark
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

    currentTileLayer = L.tileLayer(tileUrl, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 19,
      keepBuffer: 4,
    }).addTo(leafletMap)
  }

  /**
   * Zoom controls
   */
  const zoomIn = () => {
    if (leafletMap) {
      leafletMap.zoomIn()
    }
  }

  const zoomOut = () => {
    if (leafletMap) {
      leafletMap.zoomOut()
    }
  }

  const resetZoom = () => {
    if (leafletMap) {
      const bounds = calculateBounds()
      if (bounds) {
        if (Array.isArray(bounds) && bounds.length === 1) {
          leafletMap.setView(bounds[0] as [number, number], 10)
        } else {
          leafletMap.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [50, 50] })
        }
      }
    }
  }

  /**
   * Check if map is initialized
   */
  const isReady = () => {
    return leafletMap !== null
  }

  /**
   * Get the Leaflet map instance
   */
  const getMap = () => leafletMap

  return {
    expandedClusterId,
    initialize,
    cleanup,
    updateThemeTiles,
    zoomIn,
    zoomOut,
    resetZoom,
    isReady,
    getMap,
  }
}
