import type { FamilyTreeData, PersonNode, MarriageNode, TreeLayoutConfig, MarriageLine, DescentLine, SecondaryMarriageLine } from '../types/familyTree'
import { defaultLayoutConfig } from '../types/familyTree'

export interface LayoutResult {
  personNodes: PersonNode[]
  marriageNodes: MarriageNode[]
  marriageLines: MarriageLine[]
  secondaryMarriageLines: SecondaryMarriageLine[]
  descentLines: DescentLine[]
  totalWidth: number
  totalHeight: number
}

/**
 * Calculate positions for all nodes in the family tree
 * Uses simple generation-based positioning (same as SimpleTreeCanvas)
 * Nodes are positioned based on treeGeneration (Y) and treeOrder (X)
 */
export function calculateTreeLayout(
  tree: FamilyTreeData,
  config: TreeLayoutConfig = defaultLayoutConfig,
  useCurvedLines: boolean = true
): LayoutResult {
  const result: LayoutResult = {
    personNodes: [],
    marriageNodes: [],
    marriageLines: [],
    secondaryMarriageLines: [],
    descentLines: [],
    totalWidth: 0,
    totalHeight: 0
  }

  if (!tree || tree.personNodes.size === 0) {
    return result
  }

  const { nodeWidth, nodeHeight, horizontalGap, verticalGap, marriageLineLength } = config

  // Visual radius: imageSize/2 (40) + border offset (3) = 43
  const nodeRadius = nodeHeight / 2 + 3

  // Constants matching SimpleTreeCanvas
  const NODE_GAP_X = 160  // Horizontal gap between nodes
  const GENERATION_HEIGHT = 200  // Vertical gap between generations

  // Group persons by generation
  // Use node.generation (set by buildTreeByStoredLayout for the current family context)
  // NOT node.person.treeGeneration (which is the person's own family generation and wrong for married-in people)
  const personsByGeneration = new Map<number, PersonNode[]>()
  for (const node of tree.personNodes.values()) {
    const gen = node.generation
    if (!personsByGeneration.has(gen)) {
      personsByGeneration.set(gen, [])
    }
    personsByGeneration.get(gen)!.push(node)
  }

  // Sort each generation by treeOrder, then group spouses together
  for (const [gen, nodes] of personsByGeneration) {
    // Initial sort by treeOrder
    nodes.sort((a, b) => (a.person.treeOrder ?? 0) - (b.person.treeOrder ?? 0))

    // Re-order to group spouses adjacent to each other
    const ordered: PersonNode[] = []
    const placed = new Set<number>()

    for (const node of nodes) {
      if (!node.person.id || placed.has(node.person.id)) continue
      ordered.push(node)
      placed.add(node.person.id)

      // Find and place spouse(s) right after this node
      for (const mId of node.marriageIds) {
        const marriage = tree.marriageNodes.get(mId)
        if (!marriage) continue
        const spouseId = marriage.spouse1Id === node.person.id ? marriage.spouse2Id : marriage.spouse1Id
        if (!spouseId || placed.has(spouseId)) continue
        const spouseNode = nodes.find(n => n.person.id === spouseId)
        if (spouseNode) {
          ordered.push(spouseNode)
          placed.add(spouseId)
        }
      }
    }

    personsByGeneration.set(gen, ordered)
  }

  // Calculate total dimensions
  const generations = Array.from(personsByGeneration.keys())
  const minGen = Math.min(...generations)
  const maxGen = Math.max(...generations)
  const genCount = maxGen - minGen + 1
  result.totalHeight = genCount * GENERATION_HEIGHT

  // Find widest generation to determine total width
  let maxNodesInGen = 0
  for (const [, nodes] of personsByGeneration) {
    maxNodesInGen = Math.max(maxNodesInGen, nodes.length)
  }
  result.totalWidth = Math.max((maxNodesInGen - 1) * NODE_GAP_X + nodeWidth * 2, nodeWidth * 4)

  // Position all nodes in a simple grid
  const centerX = result.totalWidth / 2

  for (const [gen, nodes] of personsByGeneration) {
    // Y position based on generation
    const y = (gen - minGen) * GENERATION_HEIGHT + nodeHeight / 2

    // X positions: center the row
    const totalRowWidth = (nodes.length - 1) * NODE_GAP_X
    const startX = centerX - totalRowWidth / 2

    nodes.forEach((node, index) => {
      node.x = startX + index * NODE_GAP_X
      node.y = y
      // Store generation for later use
      node.generation = gen
    })
  }

  // Update marriage node positions (center between spouses)
  for (const marriage of tree.marriageNodes.values()) {
    const spouse1 = tree.personNodes.get(marriage.spouse1Id)
    const spouse2 = marriage.spouse2Id ? tree.personNodes.get(marriage.spouse2Id) : null

    if (spouse1 && spouse2) {
      marriage.x = (spouse1.x + spouse2.x) / 2
      marriage.y = spouse1.y
    } else if (spouse1) {
      marriage.x = spouse1.x
      marriage.y = spouse1.y
    }
  }

  // Collect results
  result.personNodes = Array.from(tree.personNodes.values())
  result.marriageNodes = Array.from(tree.marriageNodes.values())

  // Generate marriage lines (connect to circle edges) - skip single parents
  for (const marriage of tree.marriageNodes.values()) {
    // Skip single-parent nodes - no marriage line to draw
    if (marriage.spouse2Id === null) continue

    const spouse1 = tree.personNodes.get(marriage.spouse1Id)
    const spouse2 = tree.personNodes.get(marriage.spouse2Id)

    if (spouse1 && spouse2) {
      // Connect from right edge of left spouse to left edge of right spouse
      const leftSpouse = spouse1.x < spouse2.x ? spouse1 : spouse2
      const rightSpouse = spouse1.x < spouse2.x ? spouse2 : spouse1

      // Determine if this is a primary or secondary marriage
      const isPrimary = marriage.marriageOrder === 1

      if (isPrimary) {
        // Primary marriage: straight horizontal line
        result.marriageLines.push({
          x1: leftSpouse.x + nodeRadius,
          y1: leftSpouse.y,
          x2: rightSpouse.x - nodeRadius,
          y2: rightSpouse.y,
          marriageId: marriage.id,
          isPrimary: true
        })
      } else {
        // Secondary marriage: routed connector (down → horizontal → up)
        // Determine which spouse is the person with multiple marriages
        const personNode = !spouse1.isMarriedIn ? spouse1 : spouse2
        const spouseNode = spouse1.isMarriedIn ? spouse1 : spouse2

        // Route depth increases with marriage order
        const routeDepth = 30 + (marriage.marriageOrder - 1) * 15

        // Build SVG path: start below person, go down, horizontal, then up to spouse
        const personX = personNode.x
        const spouseX = spouseNode.x
        const personY = personNode.y
        const routeY = personY + nodeRadius + routeDepth

        const path = [
          `M ${personX} ${personY + nodeRadius}`,  // Start below person
          `L ${personX} ${routeY}`,                 // Down
          `L ${spouseX} ${routeY}`,                 // Horizontal
          `L ${spouseX} ${spouseNode.y + nodeRadius}`  // Up to spouse
        ].join(' ')

        result.secondaryMarriageLines.push({
          marriageId: marriage.id,
          personId: personNode.person.id!,
          spouseId: spouseNode.person.id!,
          path,
          marriageOrder: marriage.marriageOrder
        })
      }
    }
  }

  // Generate descent lines (from marriage center or single parent to children)
  // Track horizontal line Y positions to offset overlapping ones
  const usedHorizontalYs: number[] = []

  for (const marriage of tree.marriageNodes.values()) {
    if (marriage.childrenIds.length === 0) continue

    const childNodes = marriage.childrenIds
      .map(id => tree.personNodes.get(id))
      .filter((n): n is PersonNode => n !== undefined)

    if (childNodes.length === 0) continue

    const spouse1 = tree.personNodes.get(marriage.spouse1Id)
    if (!spouse1) continue

    const isSingleParent = marriage.spouse2Id === null
    const startX = isSingleParent ? spouse1.x : marriage.x
    let startY = spouse1.y + nodeRadius

    const isSecondaryMarriage = !isSingleParent && marriage.marriageOrder > 1
    if (isSecondaryMarriage) {
      const routeDepth = 30 + (marriage.marriageOrder - 1) * 15
      startY = spouse1.y + nodeRadius + routeDepth
    }

    if (useCurvedLines) {
      // CURVED MODE: individual Bezier curves from parent to each child
      for (const child of childNodes) {
        const endX = child.x
        const endY = child.y - nodeRadius
        const midY = (startY + endY) / 2
        const path = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`

        result.descentLines.push({
          marriageId: marriage.id,
          path
        })
      }
    } else {
      // STRAIGHT MODE: T-junction with anti-overlap offset
      const childY = childNodes[0].y - nodeRadius

      // Calculate base horizontal Y at 65% between parent and child
      let dropY = spouse1.y + GENERATION_HEIGHT * 0.65

      // Anti-overlap: check if this Y is too close to an existing horizontal line
      const MIN_GAP = 12
      for (const existingY of usedHorizontalYs) {
        if (Math.abs(dropY - existingY) < MIN_GAP) {
          dropY = existingY + MIN_GAP
        }
      }
      usedHorizontalYs.push(dropY)

      // Build T-junction path
      let path = `M ${startX} ${startY} L ${startX} ${dropY}`

      const childXs = childNodes.map(n => n.x)
      const minChildX = Math.min(...childXs)
      const maxChildX = Math.max(...childXs)
      const horizMinX = Math.min(minChildX, startX)
      const horizMaxX = Math.max(maxChildX, startX)

      path += ` L ${horizMinX} ${dropY}`
      if (horizMinX !== horizMaxX) {
        path += ` L ${horizMaxX} ${dropY}`
      }

      for (const child of childNodes) {
        path += ` M ${child.x} ${dropY} L ${child.x} ${childY}`
      }

      result.descentLines.push({
        marriageId: marriage.id,
        path
      })
    }
  }

  // Calculate total bounds with padding
  let minX = Infinity
  let maxX = -Infinity

  for (const node of result.personNodes) {
    minX = Math.min(minX, node.x - nodeWidth / 2)
    maxX = Math.max(maxX, node.x + nodeWidth / 2)
  }

  result.totalWidth = maxX - minX + horizontalGap * 2

  // Shift all positions so tree starts at x=0
  const offsetX = -minX + horizontalGap

  for (const node of result.personNodes) {
    node.x += offsetX
  }
  for (const node of result.marriageNodes) {
    node.x += offsetX
  }
  for (const line of result.marriageLines) {
    line.x1 += offsetX
    line.x2 += offsetX
  }
  for (const line of result.descentLines) {
    // Update path coordinates - shift X only for M/L/C commands
    // Handles: M x y, L x y, C x1 y1, x2 y2, x3 y3
    line.path = line.path.replace(/([MLC])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
      return `${cmd} ${parseFloat(x) + offsetX} ${y}`
    })
    // Also shift the control point pairs after C command (x2 y2, x3 y3)
    // The C command has: C x1 y1, x2 y2, x3 y3 - the regex above catches "C x1 y1"
    // We need to also catch the remaining coordinate pairs separated by commas
    line.path = line.path.replace(/,\s*([\d.-]+)\s+([\d.-]+)/g, (_, x, y) => {
      return `, ${parseFloat(x) + offsetX} ${y}`
    })
  }
  for (const line of result.secondaryMarriageLines) {
    // Update path coordinates - only shift X, not Y
    line.path = line.path.replace(/([ML])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
      return `${cmd} ${parseFloat(x) + offsetX} ${y}`
    })
  }

  return result
}

/**
 * Center the tree layout within a given viewport
 */
export function centerLayout(layout: LayoutResult, viewportWidth: number, viewportHeight: number): LayoutResult {
  const offsetX = (viewportWidth - layout.totalWidth) / 2
  const offsetY = (viewportHeight - layout.totalHeight) / 2

  // Only center if tree is smaller than viewport
  const dx = offsetX > 0 ? offsetX : 0
  const dy = offsetY > 0 ? offsetY : 0

  if (dx === 0 && dy === 0) return layout

  for (const node of layout.personNodes) {
    node.x += dx
    node.y += dy
  }
  for (const node of layout.marriageNodes) {
    node.x += dx
    node.y += dy
  }
  for (const line of layout.marriageLines) {
    line.x1 += dx
    line.x2 += dx
    line.y1 += dy
    line.y2 += dy
  }

  // Descent lines need path updates - simpler to recalculate
  // For now, we'll skip descent line offset since they're generated from marriage positions

  return layout
}
