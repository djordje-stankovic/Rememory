import { ref, type Ref, nextTick } from 'vue'
import * as d3 from 'd3'
import { calculateTreeLayout, type LayoutResult } from '../utils/familyTreeLayout'
import { defaultLayoutConfig, type PersonNode, type TreeLayoutConfig, type FamilyTreeData } from '../types/familyTree'
import { getDisplayName } from '../types'
import type { Relationship } from '../types'
import { useAppearance } from './useAppearance'

/**
 * Find all blood relatives of a person by traversing parent/child relationships.
 * Includes: parents, grandparents, children, grandchildren, siblings (same parents), etc.
 */
function findBloodRelatives(personId: number, relationships: Relationship[]): Set<number> {
  const bloodRelatives = new Set<number>()
  bloodRelatives.add(personId)

  // Build parent/child maps
  const parentOf = new Map<number, number[]>() // personId -> their children
  const childOf = new Map<number, number[]>()  // personId -> their parents

  for (const rel of relationships) {
    if (rel.type === 'parent') {
      // personId1 is parent of personId2
      if (!parentOf.has(rel.personId1)) parentOf.set(rel.personId1, [])
      parentOf.get(rel.personId1)!.push(rel.personId2)
      if (!childOf.has(rel.personId2)) childOf.set(rel.personId2, [])
      childOf.get(rel.personId2)!.push(rel.personId1)
    } else if (rel.type === 'child') {
      // personId1 is child of personId2
      if (!parentOf.has(rel.personId2)) parentOf.set(rel.personId2, [])
      parentOf.get(rel.personId2)!.push(rel.personId1)
      if (!childOf.has(rel.personId1)) childOf.set(rel.personId1, [])
      childOf.get(rel.personId1)!.push(rel.personId2)
    }
  }

  // BFS upward: find all ancestors
  const ancestorQueue = [personId]
  const visitedUp = new Set<number>()
  while (ancestorQueue.length > 0) {
    const current = ancestorQueue.shift()!
    if (visitedUp.has(current)) continue
    visitedUp.add(current)
    bloodRelatives.add(current)

    const parents = childOf.get(current) || []
    for (const parent of parents) {
      ancestorQueue.push(parent)
    }
  }

  // BFS downward: find all descendants
  const descendantQueue = [personId]
  const visitedDown = new Set<number>()
  while (descendantQueue.length > 0) {
    const current = descendantQueue.shift()!
    if (visitedDown.has(current)) continue
    visitedDown.add(current)
    bloodRelatives.add(current)

    const children = parentOf.get(current) || []
    for (const child of children) {
      descendantQueue.push(child)
    }
  }

  // Add siblings: people who share at least one parent with personId
  const myParents = childOf.get(personId) || []
  for (const parent of myParents) {
    const siblings = parentOf.get(parent) || []
    for (const sibling of siblings) {
      bloodRelatives.add(sibling)
      // Also add descendants of siblings (nieces, nephews)
      // We don't go that far - just direct siblings
    }
  }

  // Also: for each ancestor, find their other children (uncles/aunts) and their descendants
  // This gives us the full blood tree
  for (const ancestor of visitedUp) {
    const ancestorChildren = parentOf.get(ancestor) || []
    for (const child of ancestorChildren) {
      bloodRelatives.add(child)
      // And their descendants
      const queue = [child]
      const visited = new Set<number>()
      while (queue.length > 0) {
        const c = queue.shift()!
        if (visited.has(c)) continue
        visited.add(c)
        bloodRelatives.add(c)
        const grandchildren = parentOf.get(c) || []
        for (const gc of grandchildren) {
          queue.push(gc)
        }
      }
    }
  }

  return bloodRelatives
}

// Get appearance settings
const { maleColor, femaleColor, neutralColor, nodeSize, useCurvedLines } = useAppearance()

// Panel width constant
const PANEL_WIDTH = 400

// Transition timing constants
const TRANSITION_DURATION = 250
const TRANSITION_DELAY = 100

export interface TreeRendererOptions {
  container: Ref<HTMLDivElement | null>
  treeData: Ref<FamilyTreeData | null>
  profilePictures: Ref<Map<number, string>>
  selectedPersonId: Ref<number | null>
  isBuilderMode: Ref<boolean>
  focusPersonId: Ref<number | null>
  showPersonPanel: Ref<boolean>
  isDark: Ref<boolean>
  getFamilyNameById: (familyId: number | undefined) => string | undefined
  onNodeClick: (personId: number) => void
  onNodeRightClick?: (personId: number, x: number, y: number, event: MouseEvent) => void
  onFamilyTagClick: (familyName: string, personId: number, event: Event) => void
}

export function useTreeRenderer(options: TreeRendererOptions) {
  const {
    container,
    treeData,
    profilePictures,
    selectedPersonId,
    isBuilderMode,
    focusPersonId,
    showPersonPanel,
    isDark,
    getFamilyNameById,
    onNodeClick,
    onNodeRightClick,
    onFamilyTagClick,
  } = options

  // Config
  const config: TreeLayoutConfig = { ...defaultLayoutConfig }

  // Internal state
  let zoomBehavior: d3.ZoomBehavior<SVGSVGElement, unknown> | null = null
  let isTransitioning = false

  // Exposed state
  const currentTransform = ref({ x: 0, y: 0, k: 1 })
  const currentTreeBounds = ref<{ width: number; height: number; offsetX: number; offsetY: number } | null>(null)

  // Calculate visible center accounting for panel
  const getVisibleCenter = (width: number, height: number) => {
    let actualPanelWidth = PANEL_WIDTH
    if (showPersonPanel.value) {
      const panelEl = document.querySelector('.panel-container')
      if (panelEl) {
        actualPanelWidth = panelEl.getBoundingClientRect().width
      }
    }
    const visibleWidth = showPersonPanel.value ? width - actualPanelWidth : width
    const visibleCenterX = showPersonPanel.value ? actualPanelWidth + visibleWidth / 2 : width / 2
    const visibleCenterY = height / 2
    return { visibleCenterX, visibleCenterY, visibleWidth }
  }

  // Helper: render the visual content of a person node
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderPersonNodeContent = (
    g: d3.Selection<SVGGElement, any, null, undefined>,
    node: PersonNode,
    clipIdPrefix: string = ''
  ) => {
    const picUrl = node.person.id ? profilePictures.value.get(node.person.id) : undefined
    const hasImage = !!picUrl
    const imageSize = nodeSize.value * 2 // Use settings-based size

    // Get gender-based color from appearance settings
    const getGenderColor = () => {
      if (node.person.gender === 'male') return maleColor.value
      if (node.person.gender === 'female') return femaleColor.value
      return neutralColor.value
    }
    const genderColor = getGenderColor()

    // Colors: birth family members get bold styling, married-in get subtle styling
    const circleStroke = node.isMarriedIn ? 'var(--graph-arrow)' : genderColor
    const circleFill = genderColor
    const initialsColor = '#ffffff' // White text on colored background
    const textColor = node.isMarriedIn ? 'var(--text-muted)' : 'var(--text-primary)'
    const nameWeight = node.isMarriedIn ? '400' : '600'

    // Selection halo
    const isSelected = selectedPersonId.value === node.person.id
    g.append('circle')
      .attr('class', 'selection-halo')
      .attr('cx', 0)
      .attr('cy', 0)
      .attr('r', imageSize / 2 + 18)
      .attr('fill', 'none')
      .attr('stroke', 'var(--accent-bg)')
      .attr('stroke-width', 6)
      .attr('opacity', isSelected ? 0.2 : 0)
      .style('filter', 'blur(6px)')

    // Blood relative halo (crisp colored ring, shown when a relative is selected)
    g.append('circle')
      .attr('class', 'blood-halo')
      .attr('cx', 0)
      .attr('cy', 0)
      .attr('r', imageSize / 2 + 8)
      .attr('fill', 'none')
      .attr('stroke', '#f97316')
      .attr('stroke-width', 2.5)
      .attr('opacity', 0)

    // Circle background
    g.append('circle')
      .attr('class', 'node-circle-bg')
      .attr('cx', 0)
      .attr('cy', 0)
      .attr('r', imageSize / 2 + 3)
      .attr('fill', 'none')
      .attr('stroke', circleStroke)
      .attr('stroke-width', node.isMarriedIn ? 1.5 : 2.5)
      .attr('stroke-dasharray', node.isMarriedIn ? '4,2' : 'none')

    // Profile picture or placeholder
    if (hasImage) {
      const clipId = `clip-${clipIdPrefix}${node.person.id}`

      g.append('clipPath')
        .attr('id', clipId)
        .append('circle')
        .attr('cx', 0)
        .attr('cy', 0)
        .attr('r', imageSize / 2)

      g.append('image')
        .attr('class', 'profile-pic')
        .attr('x', -imageSize / 2)
        .attr('y', -imageSize / 2)
        .attr('width', imageSize)
        .attr('height', imageSize)
        .attr('href', picUrl)
        .attr('clip-path', `url(#${clipId})`)
        .attr('preserveAspectRatio', 'xMidYMid slice')
    } else {
      // Placeholder circle with initials
      g.append('circle')
        .attr('class', 'node-placeholder')
        .attr('cx', 0)
        .attr('cy', 0)
        .attr('r', imageSize / 2)
        .attr('fill', circleFill)

      const initials = (node.person.firstName?.[0] || '') + (node.person.lastName?.[0] || '')
      g.append('text')
        .attr('class', 'node-initials')
        .attr('x', 0)
        .attr('y', 0)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 24)
        .attr('font-weight', '500')
        .attr('font-family', 'Inter, system-ui, sans-serif')
        .attr('fill', initialsColor)
        .text(initials.toUpperCase())
    }

    // Name text below the circle
    const nameY = imageSize / 2 + 18
    g.append('text')
      .attr('class', 'node-name')
      .attr('x', 0)
      .attr('y', nameY)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 13)
      .attr('font-weight', nameWeight)
      .attr('font-family', 'Inter, system-ui, sans-serif')
      .attr('fill', textColor)
      .text(getDisplayName(node.person))

    // Birth family tag for married-in persons
    let nextY = nameY + 16
    const marriedInFamilyName = node.isMarriedIn ? getFamilyNameById(node.person.familyId) : null
    if (node.isMarriedIn && marriedInFamilyName) {
      g.append('text')
        .attr('class', 'family-tag')
        .attr('x', 0)
        .attr('y', nextY)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 10)
        .attr('font-family', 'Inter, system-ui, sans-serif')
        .attr('fill', 'var(--accent-bg)')
        .attr('cursor', 'pointer')
        .text(`[${marriedInFamilyName}]`)
        .on('click', (event) => {
          event.stopPropagation()
          onFamilyTagClick(marriedInFamilyName, node.person.id!, event)
        })
        .on('mouseenter', function() {
          d3.select(this).attr('text-decoration', 'underline')
        })
        .on('mouseleave', function() {
          d3.select(this).attr('text-decoration', 'none')
        })
      nextY += 14
    }

    // Birth/death years
    const years: string[] = []
    if (node.person.birthDate) years.push(node.person.birthDate.substring(0, 4))
    if (node.person.deathDate) years.push(node.person.deathDate.substring(0, 4))
    if (years.length > 0) {
      g.append('text')
        .attr('class', 'node-years')
        .attr('x', 0)
        .attr('y', nextY)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 11)
        .attr('font-family', 'Inter, system-ui, sans-serif')
        .attr('fill', 'var(--text-muted)')
        .text(years.join(' – '))
    }

    // Tooltip
    g.append('title').text(getDisplayName(node.person))
  }

  // Render tree elements (connectors, nodes, expanders)
  const renderTreeElements = (
    layout: LayoutResult,
    offsetX: number,
    offsetY: number,
    connectorsGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
    nodesGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
    expandersGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
    withFadeIn: boolean
  ) => {
    // Clear existing content
    connectorsGroup.selectAll('*').remove()
    nodesGroup.selectAll('*').remove()
    expandersGroup.selectAll('*').remove()

    // Render marriage lines with heart symbol
    for (const line of layout.marriageLines) {
      const x1 = line.x1 + offsetX
      const y1 = line.y1 + offsetY
      const x2 = line.x2 + offsetX
      const y2 = line.y2 + offsetY
      const centerX = (x1 + x2) / 2
      const centerY = (y1 + y2) / 2

      connectorsGroup.append('line')
        .attr('class', 'marriage-line')
        .attr('data-marriage-id', line.marriageId)
        .attr('x1', x1)
        .attr('y1', y1)
        .attr('x2', x2)
        .attr('y2', y2)
        .attr('stroke', 'var(--graph-line)')
        .attr('stroke-width', 2)
        .style('opacity', withFadeIn ? 0 : 1)

      connectorsGroup.append('text')
        .attr('class', 'marriage-symbol')
        .attr('data-marriage-id', line.marriageId)
        .attr('x', centerX)
        .attr('y', centerY)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 12)
        .attr('fill', 'var(--graph-line)')
        .style('opacity', withFadeIn ? 0 : 1)
        .text('♥')
    }

    // Render descent lines
    for (const line of layout.descentLines) {
      let offsetPath = line.path.replace(/([MLC])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
        return `${cmd} ${parseFloat(x) + offsetX} ${parseFloat(y) + offsetY}`
      })
      offsetPath = offsetPath.replace(/,\s*([\d.-]+)\s+([\d.-]+)/g, (_, x, y) => {
        return `, ${parseFloat(x) + offsetX} ${parseFloat(y) + offsetY}`
      })

      connectorsGroup.append('path')
        .attr('class', 'descent-line')
        .attr('data-marriage-id', line.marriageId)
        .attr('d', offsetPath)
        .attr('stroke', 'var(--graph-line)')
        .attr('stroke-width', 1.5)
        .attr('fill', 'none')
        .style('opacity', withFadeIn ? 0 : 1)
    }

    // Render secondary marriage lines (routed connectors with empty heart)
    for (const line of layout.secondaryMarriageLines) {
      const offsetPath = line.path.replace(/([ML])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
        return `${cmd} ${parseFloat(x) + offsetX} ${parseFloat(y) + offsetY}`
      })

      connectorsGroup.append('path')
        .attr('class', 'secondary-marriage-line')
        .attr('data-marriage-id', line.marriageId)
        .attr('d', offsetPath)
        .attr('stroke', 'var(--graph-line)')
        .attr('stroke-width', 1.5)
        .attr('fill', 'none')
        .style('opacity', withFadeIn ? 0 : 1)

      // Find midpoint of horizontal segment for heart placement
      // The path is: M personX y1 L personX routeY L spouseX routeY L spouseX y2
      // Heart goes at midpoint of the horizontal segment
      const pathMatch = line.path.match(/M\s*([\d.-]+)\s+([\d.-]+)\s+L\s*([\d.-]+)\s+([\d.-]+)\s+L\s*([\d.-]+)\s+([\d.-]+)/)
      if (pathMatch) {
        const personX = parseFloat(pathMatch[3])
        const routeY = parseFloat(pathMatch[4])
        const spouseX = parseFloat(pathMatch[5])
        const midX = (personX + spouseX) / 2 + offsetX
        const midY = routeY + offsetY

        connectorsGroup.append('text')
          .attr('class', 'secondary-marriage-symbol')
          .attr('data-marriage-id', line.marriageId)
          .attr('x', midX)
          .attr('y', midY)
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'middle')
          .attr('font-size', 12)
          .attr('fill', 'var(--graph-line)')
          .style('opacity', withFadeIn ? 0 : 1)
          .text('♡')
      }
    }

    // Render person nodes
    for (const node of layout.personNodes) {
      const posX = node.x + offsetX
      const posY = node.y + offsetY

      const g = nodesGroup.append('g')
        .attr('class', 'person-node')
        .attr('data-person-id', node.person.id ?? '')
        .attr('cursor', 'pointer')
        .attr('transform', `translate(${posX}, ${posY})`)
        .style('opacity', withFadeIn ? 0 : 1)
        .datum(node)
        .on('click', () => handleNodeClick(node.person.id!))
        .on('contextmenu', (event: MouseEvent) => handleNodeRightClick(node.person.id!, event))

      renderPersonNodeContent(g, node)
    }

    // Fade in if requested
    if (withFadeIn) {
      connectorsGroup.selectAll('*')
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 1)

      nodesGroup.selectAll('*')
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 1)

      expandersGroup.selectAll('*')
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 1)
    }
  }

  // Internal node click handler
  const handleNodeClick = (personId: number) => {
    if (isBuilderMode.value) return
    onNodeClick(personId)
  }

  // Internal node right-click handler
  const handleNodeRightClick = (personId: number, event: MouseEvent) => {
    event.preventDefault()
    if (isBuilderMode.value) return
    if (onNodeRightClick) {
      onNodeRightClick(personId, event.clientX, event.clientY, event)
    }
  }

  // Pan to center on a specific screen position (for anchor node transitions)
  const panToFocusAtPosition = (_personId: number, nodeX: number, nodeY: number) => {
    if (!zoomBehavior || !container.value) {
      isTransitioning = false
      return
    }

    const width = container.value.clientWidth
    const height = container.value.clientHeight
    const { visibleCenterX, visibleCenterY } = getVisibleCenter(width, height)

    const svg = d3.select(container.value).select<SVGSVGElement>('svg')

    const targetX = visibleCenterX - nodeX
    const targetY = visibleCenterY - nodeY

    svg.transition()
      .duration(400)
      .delay(TRANSITION_DURATION + TRANSITION_DELAY)
      .call(
        zoomBehavior.transform,
        d3.zoomIdentity.translate(targetX, targetY)
      )
      .on('end', () => {
        isTransitioning = false
      })
  }

  // Main render function
  const render = () => {
    if (!container.value || !treeData.value) return

    const width = container.value.clientWidth
    const height = container.value.clientHeight
    const { visibleCenterX, visibleCenterY } = getVisibleCenter(width, height)

    // Calculate layout
    const layout = calculateTreeLayout(treeData.value, config, useCurvedLines.value)

    // Get or create SVG
    let svg = d3.select(container.value).select<SVGSVGElement>('svg')

    if (svg.empty()) {
      svg = d3.select(container.value)
        .append('svg')
        .attr('width', '100%')
        .attr('height', '100%')
        .attr('viewBox', [0, 0, width, height].join(' '))
        .style('cursor', 'grab')
        .style('background', 'transparent')

      // Star field background (dark mode only, like cosmic view)
      const stars = svg.append('g').attr('class', 'stars')
      for (let i = 0; i < 80; i++) {
        stars.append('circle')
          .attr('cx', Math.random() * width)
          .attr('cy', Math.random() * height)
          .attr('r', Math.random() * 1.2 + 0.3)
          .attr('fill', 'rgba(255,255,255,0.3)')
          .attr('opacity', isDark.value ? 1 : 0)
      }

      // Create zoom container group
      const zoomContainer = svg.append('g').attr('class', 'zoom-container')

      // Create groups inside zoom container
      zoomContainer.append('g').attr('class', 'connectors')
      zoomContainer.append('g').attr('class', 'nodes')
      zoomContainer.append('g').attr('class', 'expanders')

      // Setup zoom behavior
      zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.2, 4])
        .on('zoom', (event) => {
          zoomContainer.attr('transform', event.transform.toString())
          currentTransform.value = {
            x: event.transform.x,
            y: event.transform.y,
            k: event.transform.k
          }
        })
        .on('start', () => {
          svg.style('cursor', 'grabbing')
        })
        .on('end', () => {
          svg.style('cursor', isBuilderMode.value ? 'cell' : 'grab')
        })

      svg.call(zoomBehavior)
    } else {
      svg.attr('viewBox', [0, 0, width, height].join(' '))
    }

    const zoomContainer = svg.select<SVGGElement>('g.zoom-container')
    const connectorsGroup = zoomContainer.select<SVGGElement>('g.connectors')
    const nodesGroup = zoomContainer.select<SVGGElement>('g.nodes')
    const expandersGroup = zoomContainer.select<SVGGElement>('g.expanders')

    // Calculate offset to center tree
    const offsetX = visibleCenterX - layout.totalWidth / 2
    const offsetY = visibleCenterY - layout.totalHeight / 2

    // Store bounds for fit-to-screen
    currentTreeBounds.value = {
      width: layout.totalWidth,
      height: layout.totalHeight,
      offsetX,
      offsetY
    }

    // Check if we have a focus person (for family switch transitions)
    const currentFocusId = focusPersonId.value

    // Skip if transition is in progress
    if (isTransitioning && currentFocusId === null) {
      return
    }

    if (currentFocusId !== null) {
      focusPersonId.value = null

      // Find the focus node in the NEW layout
      const newFocusNode = layout.personNodes.find(n => n.person.id === currentFocusId)
      if (!newFocusNode) {
        isTransitioning = false
        renderTreeElements(layout, offsetX, offsetY, connectorsGroup, nodesGroup, expandersGroup, false)
        return
      }

      // Interrupt any ongoing transitions
      connectorsGroup.selectAll('*').interrupt()
      nodesGroup.selectAll('*').interrupt()
      expandersGroup.selectAll('*').interrupt()

      // Find the anchor node in current DOM
      const anchorNodeSelector = `g.person-node[data-person-id="${currentFocusId}"]`
      const existingAnchorNode = nodesGroup.select(anchorNodeSelector)
      const anchorExists = !existingAnchorNode.empty()

      // If anchor doesn't exist in current DOM (switching to a completely different family),
      // skip the fancy transition - just do a clean render and pan to focus
      if (!anchorExists) {
        isTransitioning = false
        renderTreeElements(layout, offsetX, offsetY, connectorsGroup, nodesGroup, expandersGroup, true)
        setTimeout(() => {
          panToPersonNode(currentFocusId)
        }, 50)
        return
      }

      isTransitioning = true

      // PHASE 1: Fade out everything EXCEPT the anchor node
      connectorsGroup.selectAll('*')
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 0)
        .remove()

      expandersGroup.selectAll('*')
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 0)
        .remove()

      nodesGroup.selectAll('g.person-node')
        .filter(function() {
          return d3.select(this).attr('data-person-id') !== String(currentFocusId)
        })
        .transition()
        .duration(TRANSITION_DURATION)
        .style('opacity', 0)
        .remove()

      // PHASE 2: After fade out, draw new tree around anchor
      setTimeout(() => {
        connectorsGroup.selectAll('*').remove()
        expandersGroup.selectAll('*').remove()

        let anchorCurrentX = 0
        let anchorCurrentY = 0

        if (anchorExists) {
          const transformAttr = existingAnchorNode.attr('transform')
          const match = transformAttr?.match(/translate\(([\d.-]+),\s*([\d.-]+)\)/)
          if (match) {
            anchorCurrentX = parseFloat(match[1])
            anchorCurrentY = parseFloat(match[2])
          }
        }

        const anchorLayoutX = newFocusNode.x + offsetX
        const anchorLayoutY = newFocusNode.y + offsetY

        const extraOffsetX = anchorCurrentX - anchorLayoutX
        const extraOffsetY = anchorCurrentY - anchorLayoutY

        const totalOffsetX = offsetX + extraOffsetX
        const totalOffsetY = offsetY + extraOffsetY

        // Render marriage lines
        for (const line of layout.marriageLines) {
          const x1 = line.x1 + totalOffsetX
          const y1 = line.y1 + totalOffsetY
          const x2 = line.x2 + totalOffsetX
          const y2 = line.y2 + totalOffsetY
          const centerX = (x1 + x2) / 2
          const centerY = (y1 + y2) / 2

          connectorsGroup.append('line')
            .attr('class', 'marriage-line')
            .attr('data-marriage-id', line.marriageId)
            .attr('x1', x1)
            .attr('y1', y1)
            .attr('x2', x2)
            .attr('y2', y2)
            .attr('stroke', 'var(--graph-line)')
            .attr('stroke-width', 2)
            .style('opacity', 0)
            .transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 1)

          connectorsGroup.append('text')
            .attr('class', 'marriage-symbol')
            .attr('data-marriage-id', line.marriageId)
            .attr('x', centerX)
            .attr('y', centerY)
            .attr('text-anchor', 'middle')
            .attr('dominant-baseline', 'middle')
            .attr('font-size', 12)
            .attr('fill', 'var(--graph-line)')
            .style('opacity', 0)
            .transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 1)
            .text('♥')
        }

        // Descent lines (curved)
        for (const line of layout.descentLines) {
          let offsetPath = line.path.replace(/([MLC])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
            return `${cmd} ${parseFloat(x) + totalOffsetX} ${parseFloat(y) + totalOffsetY}`
          })
          offsetPath = offsetPath.replace(/,\s*([\d.-]+)\s+([\d.-]+)/g, (_, x, y) => {
            return `, ${parseFloat(x) + totalOffsetX} ${parseFloat(y) + totalOffsetY}`
          })

          connectorsGroup.append('path')
            .attr('class', 'descent-line')
            .attr('data-marriage-id', line.marriageId)
            .attr('d', offsetPath)
            .attr('stroke', 'var(--graph-line)')
            .attr('stroke-width', 1.5)
            .attr('fill', 'none')
            .style('opacity', 0)
            .transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 1)
        }

        // Secondary marriage lines
        for (const line of layout.secondaryMarriageLines) {
          const offsetPath = line.path.replace(/([ML])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
            return `${cmd} ${parseFloat(x) + totalOffsetX} ${parseFloat(y) + totalOffsetY}`
          })

          connectorsGroup.append('path')
            .attr('class', 'secondary-marriage-line')
            .attr('data-marriage-id', line.marriageId)
            .attr('d', offsetPath)
            .attr('stroke', 'var(--graph-line)')
            .attr('stroke-width', 1.5)
            .attr('fill', 'none')
            .style('opacity', 0)
            .transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 1)

          // Heart at midpoint of horizontal segment
          const pathMatch = line.path.match(/M\s*([\d.-]+)\s+([\d.-]+)\s+L\s*([\d.-]+)\s+([\d.-]+)\s+L\s*([\d.-]+)\s+([\d.-]+)/)
          if (pathMatch) {
            const personX = parseFloat(pathMatch[3])
            const routeY = parseFloat(pathMatch[4])
            const spouseX = parseFloat(pathMatch[5])
            const midX = (personX + spouseX) / 2 + totalOffsetX
            const midY = routeY + totalOffsetY

            connectorsGroup.append('text')
              .attr('class', 'secondary-marriage-symbol')
              .attr('data-marriage-id', line.marriageId)
              .attr('x', midX)
              .attr('y', midY)
              .attr('text-anchor', 'middle')
              .attr('dominant-baseline', 'middle')
              .attr('font-size', 12)
              .attr('fill', 'var(--graph-line)')
              .style('opacity', 0)
              .transition()
              .duration(TRANSITION_DURATION)
              .style('opacity', 1)
              .text('♡')
          }
        }

        // Animate anchor node style change
        if (anchorExists) {
          existingAnchorNode.select('circle.node-circle-bg')
            .transition()
            .duration(TRANSITION_DURATION)
            .attr('stroke', 'var(--text-primary)')
            .attr('stroke-width', 2.5)
            .attr('stroke-dasharray', 'none')

          existingAnchorNode.select('circle.node-placeholder')
            .transition()
            .duration(TRANSITION_DURATION)
            .attr('fill', 'var(--graph-focused-bg)')

          existingAnchorNode.select('text.node-name')
            .transition()
            .duration(TRANSITION_DURATION)
            .attr('fill', 'var(--text-primary)')
            .attr('font-weight', '600')

          existingAnchorNode.select('text.node-initials')
            .transition()
            .duration(TRANSITION_DURATION)
            .attr('fill', 'var(--graph-focused-text)')

          existingAnchorNode.select('text.family-tag')
            .transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 0)
            .remove()
        }

        // Person nodes (except anchor)
        for (const node of layout.personNodes) {
          if (node.person.id === currentFocusId && anchorExists) {
            existingAnchorNode.attr('data-person-id', node.person.id)
            continue
          }

          const nodeX = node.x + totalOffsetX
          const nodeY = node.y + totalOffsetY

          const g = nodesGroup.append('g')
            .attr('class', 'person-node')
            .attr('data-person-id', node.person.id ?? '')
            .attr('cursor', 'pointer')
            .attr('transform', `translate(${nodeX}, ${nodeY})`)
            .style('opacity', 0)
            .on('click', () => handleNodeClick(node.person.id!))

          renderPersonNodeContent(g, node, 't-')

          g.transition()
            .duration(TRANSITION_DURATION)
            .style('opacity', 1)
        }

        // PHASE 3: Pan to center on anchor, then clear transition lock
        setTimeout(() => {
          panToFocusAtPosition(currentFocusId, anchorCurrentX, anchorCurrentY)
          isTransitioning = false
        }, TRANSITION_DURATION)

      }, TRANSITION_DURATION + 50)

    } else {
      // Normal render
      renderTreeElements(layout, offsetX, offsetY, connectorsGroup, nodesGroup, expandersGroup, false)
    }
  }

  // Zoom controls
  const zoomIn = () => {
    if (!container.value || !zoomBehavior) return
    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    svg.transition().duration(200).call(zoomBehavior.scaleBy, 1.3)
  }

  const zoomOut = () => {
    if (!container.value || !zoomBehavior) return
    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    svg.transition().duration(200).call(zoomBehavior.scaleBy, 0.7)
  }

  const resetZoom = async (clearSelectionFn?: () => void) => {
    if (clearSelectionFn && selectedPersonId.value) {
      clearSelectionFn()
      await nextTick()
    }

    if (!container.value || !zoomBehavior || !currentTreeBounds.value) return

    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    const containerWidth = container.value.clientWidth
    const containerHeight = container.value.clientHeight

    const padding = 60
    const treeWidth = currentTreeBounds.value.width
    const treeHeight = currentTreeBounds.value.height

    const scaleX = (containerWidth - padding * 2) / treeWidth
    const scaleY = (containerHeight - padding * 2) / treeHeight
    const scale = Math.min(scaleX, scaleY, 1.5)

    const centerX = containerWidth / 2
    const centerY = containerHeight / 2

    const treeCenterX = currentTreeBounds.value.offsetX + treeWidth / 2
    const treeCenterY = currentTreeBounds.value.offsetY + treeHeight / 2

    const translateX = centerX - treeCenterX * scale
    const translateY = centerY - treeCenterY * scale

    const transform = d3.zoomIdentity
      .translate(translateX, translateY)
      .scale(scale)

    svg.transition().duration(400).call(zoomBehavior.transform, transform)
  }

  // Pan to center on a person node
  const panToPersonNode = (personId: number) => {
    if (!zoomBehavior || !container.value) return

    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    const node = svg.select(`[data-person-id="${personId}"]`)

    if (node.empty()) return

    const transform = node.attr('transform')
    const match = transform?.match(/translate\(([\d.-]+),\s*([\d.-]+)\)/)
    if (!match) return

    const nodeX = parseFloat(match[1])
    const nodeY = parseFloat(match[2])

    const width = container.value.clientWidth
    const height = container.value.clientHeight
    const { visibleCenterX, visibleCenterY } = getVisibleCenter(width, height)

    const targetX = visibleCenterX - nodeX
    const targetY = visibleCenterY - nodeY

    svg.transition()
      .duration(400)
      .call(
        zoomBehavior.transform,
        d3.zoomIdentity.translate(targetX, targetY)
      )
  }

  // Update selection halo for a node + highlight blood relatives
  const updateSelectionHalo = (personId: number | null, relationships?: Relationship[]) => {
    if (!container.value) return

    const svg = d3.select(container.value).select<SVGSVGElement>('svg')

    // Reset selection halos
    svg.selectAll('.selection-halo')
      .transition()
      .duration(300)
      .attr('opacity', 0)

    // Reset blood relative halos
    svg.selectAll('.blood-halo')
      .transition()
      .duration(300)
      .attr('opacity', 0)

    // Reset all node opacities (restore full visibility)
    svg.selectAll('g.person-node')
      .transition()
      .duration(300)
      .style('opacity', 1)

    // Reset connector colors back to default
    svg.selectAll('.descent-line, .secondary-marriage-line')
      .transition()
      .duration(300)
      .attr('stroke', 'var(--graph-line)')
      .attr('stroke-width', 1.5)

    svg.selectAll('.marriage-line')
      .transition()
      .duration(300)
      .attr('stroke', 'var(--graph-line)')
      .attr('stroke-width', 2)

    svg.selectAll('.marriage-symbol, .secondary-marriage-symbol')
      .transition()
      .duration(300)
      .attr('fill', 'var(--graph-line)')

    if (personId) {
      // Highlight selected node halo
      svg.select(`[data-person-id="${personId}"] .selection-halo`)
        .transition()
        .duration(200)
        .attr('opacity', 0.2)

      // If relationships provided, highlight blood relatives with colored rings + line colors
      if (relationships && relationships.length > 0) {
        const bloodRelativeIds = findBloodRelatives(personId, relationships)
        const highlightColor = isDark.value ? '#fb923c' : '#ea580c'

        // Dim non-blood-relative nodes for cleaner focus
        svg.selectAll('g.person-node').each(function() {
          const node = d3.select(this)
          const nodePersonId = parseInt(node.attr('data-person-id'))
          if (!isNaN(nodePersonId) && !bloodRelativeIds.has(nodePersonId)) {
            node.transition()
              .duration(300)
              .style('opacity', 0.25)
          }
        })

        // Show blood-halo ring on blood relative nodes (except selected person who has selection halo)
        for (const id of bloodRelativeIds) {
          if (id === personId) continue
          svg.select(`[data-person-id="${id}"] .blood-halo`)
            .transition()
            .duration(300)
            .attr('stroke', highlightColor)
            .attr('opacity', 0.7)
        }

        // Highlight connector lines that connect blood relatives
        if (treeData.value) {
          for (const marriage of treeData.value.marriageNodes.values()) {
            const spouse1IsBlood = bloodRelativeIds.has(marriage.spouse1Id)
            const spouse2IsBlood = marriage.spouse2Id ? bloodRelativeIds.has(marriage.spouse2Id) : false
            const bothSpousesBlood = spouse1IsBlood && spouse2IsBlood
            const hasBloodParent = spouse1IsBlood || spouse2IsBlood
            const mid = marriage.id

            // Highlight marriage line only if BOTH spouses are blood relatives
            if (bothSpousesBlood) {
              svg.selectAll(`.marriage-line[data-marriage-id="${mid}"]`)
                .transition()
                .duration(300)
                .attr('stroke', highlightColor)
                .attr('stroke-width', 2.5)

              svg.selectAll(`.marriage-symbol[data-marriage-id="${mid}"]`)
                .transition()
                .duration(300)
                .attr('fill', highlightColor)

              // Highlight secondary marriage line
              svg.selectAll(`.secondary-marriage-line[data-marriage-id="${mid}"]`)
                .transition()
                .duration(300)
                .attr('stroke', highlightColor)
                .attr('stroke-width', 2)

              svg.selectAll(`.secondary-marriage-symbol[data-marriage-id="${mid}"]`)
                .transition()
                .duration(300)
                .attr('fill', highlightColor)
            }

            // Highlight descent lines if at least one parent is blood AND children are blood
            if (hasBloodParent) {
              const hasBloodChild = marriage.childrenIds.some(id => bloodRelativeIds.has(id))
              if (hasBloodChild) {
                svg.selectAll(`.descent-line[data-marriage-id="${mid}"]`)
                  .transition()
                  .duration(300)
                  .attr('stroke', highlightColor)
                  .attr('stroke-width', 2)
              }
            }
          }
        }
      }
    }
  }

  // Set cursor style
  const setCursor = (cursor: string) => {
    if (!container.value) return
    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    svg.style('cursor', cursor)
  }

  // Apply a transform (for builder overlay zoom/pan)
  const applyTransform = (x: number, y: number, k: number) => {
    if (!container.value || !zoomBehavior) return
    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    const transform = d3.zoomIdentity.translate(x, y).scale(k)
    svg.call(zoomBehavior.transform, transform)
  }

  // Check if renderer is ready (has zoom behavior set up)
  const isReady = () => zoomBehavior !== null

  // Update star visibility when theme changes (only show in dark mode)
  const updateStarColors = () => {
    if (!container.value) return
    const svg = d3.select(container.value).select<SVGSVGElement>('svg')
    svg.selectAll('g.stars circle')
      .attr('opacity', isDark.value ? 1 : 0)
  }

  return {
    // State
    currentTransform,
    currentTreeBounds,

    // Methods
    render,
    zoomIn,
    zoomOut,
    resetZoom,
    panToPersonNode,
    updateSelectionHalo,
    setCursor,
    applyTransform,
    isReady,
    updateStarColors,
  }
}
