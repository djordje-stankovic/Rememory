import type { Person } from './index'

// Base tree node
export interface FamilyTreeNode {
  type: 'person' | 'marriage'
  id: string
  generation: number
  x: number
  y: number
}

// Person node in the tree
export interface PersonNode extends FamilyTreeNode {
  type: 'person'
  person: Person
  isMarriedIn: boolean  // true if person married into the current family
  marriageIds: string[]         // All marriage IDs this person is part of
  primaryMarriageId?: string    // First/main marriage (for layout reference)
  // Cross-family expansion support
  isBoundaryNode: boolean       // true if this node is at a family boundary (different familyId with descendants)
  boundaryFamilyName?: string   // The family name this node can expand into
  isExpanded: boolean           // Whether the cross-family subtree is currently shown
}

// Marriage connection (not rendered as a node, but used for layout)
// Can represent either a married couple OR a single parent with children
export interface MarriageNode extends FamilyTreeNode {
  type: 'marriage'
  spouse1Id: number
  spouse2Id: number | null  // null for single parents
  childrenIds: number[]
  marriageOrder: number           // 1 = primary, 2-3 = secondary
  oldestChildBirthDate?: string   // For sorting marriages by oldest child
}

// Complete family tree data structure
export interface FamilyTreeData {
  familyName: string
  rootCouple: { spouse1: Person; spouse2: Person } | null
  rootPerson: Person | null  // For single-person roots (no spouse)
  personNodes: Map<number, PersonNode>  // keyed by person.id
  marriageNodes: Map<string, MarriageNode>  // keyed by "m_{id1}_{id2}"
  generations: Map<number, PersonNode[]>  // generation number -> persons
  maxGeneration: number
  minGeneration: number
}

// Layout configuration
export interface TreeLayoutConfig {
  nodeWidth: number
  nodeHeight: number
  horizontalGap: number
  verticalGap: number
  marriageLineLength: number
}

export const defaultLayoutConfig: TreeLayoutConfig = {
  nodeWidth: 140,
  nodeHeight: 80,  // Circle diameter
  horizontalGap: 40,
  verticalGap: 150,  // Increased for text below circles
  marriageLineLength: 50
}

// Rendered connector lines
export interface MarriageLine {
  x1: number
  y1: number
  x2: number
  y2: number
  marriageId: string
  isPrimary: boolean  // true = straight line, false = routed connector
}

// Secondary marriage connector (routed path)
export interface SecondaryMarriageLine {
  marriageId: string
  personId: number                // Person with multiple marriages
  spouseId: number
  path: string                    // SVG path: down, horizontal, up
  marriageOrder: number           // 2 or 3
}

export interface DescentLine {
  marriageId: string
  path: string  // SVG path d attribute
}
