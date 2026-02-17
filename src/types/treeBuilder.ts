// Tree Builder types for visual node placement and connection

export type ConnectionType = 'parent' | 'child' | 'spouse'
export type BuilderTool = 'select' | 'add' | 'connect'

// Generation zone for drag-and-drop placement
export interface GenerationZone {
  generation: number        // -2, -1, 0, +1, +2, etc.
  yStart: number           // Top of zone in pixels
  yEnd: number             // Bottom of zone in pixels
  isUnlocked: boolean      // Can user drop nodes here?
  label: string            // "Grandparents", "Parents", "You", "Children", etc.
}

// Dragging state for new node placement
export interface DraggingNode {
  tempId: string
  x: number
  y: number
  targetGeneration: number | null  // Which generation zone we're over
  isValidDrop: boolean             // Can we drop here?
}

// Connection being created between two nodes
export interface PendingConnectionDrag {
  fromPersonId: number
  fromX: number
  fromY: number
  toX: number              // Current mouse position
  toY: number
  toPersonId?: number      // If hovering over another node
}

export interface PendingConnection {
  type: ConnectionType
  targetPersonId: number
  targetPersonName: string
}

export interface BuilderFormData {
  // Basic info
  firstName: string
  lastName: string
  nickname: string
  gender: 'male' | 'female' | ''
  // Dates
  birthDate: string
  birthDateUnknown: boolean
  deathDate: string
  deathDateUnknown: boolean
  // Places
  birthPlace: string
  residenceLocation: string
  residenceLat?: number
  residenceLng?: number
  // Family
  familyId?: number
  // Bio
  bio: string
}

export interface PendingNode {
  tempId: string
  x: number
  y: number
  // For new nodes, we use form data
  // For editing existing nodes, we also store the person ID
  existingPersonId?: number
  formData: BuilderFormData
  // New: generation placement from drag-and-drop
  treeGeneration?: number
  treeOrder?: number
}

export const defaultFormData: BuilderFormData = {
  firstName: '',
  lastName: '',
  nickname: '',
  gender: '',
  birthDate: '',
  birthDateUnknown: false,
  deathDate: '',
  deathDateUnknown: false,
  birthPlace: '',
  residenceLocation: '',
  bio: ''
}

export interface TreeBuilderState {
  isBuilderMode: boolean
  activeTool: BuilderTool
  pendingNode: PendingNode | null
  pendingConnections: PendingConnection[]
  isTargetingMode: boolean
  targetingType: ConnectionType | null
  validTargetIds: number[]
}

// Hotspot positions relative to node center
export interface HotspotPosition {
  type: ConnectionType
  x: number
  y: number
  label: string
}

// Default hotspot layout around a node
export const HOTSPOT_POSITIONS: HotspotPosition[] = [
  { type: 'parent', x: 0, y: -60, label: 'Parent' },
  { type: 'child', x: 0, y: 60, label: 'Child' },
  { type: 'spouse', x: -60, y: 0, label: 'Spouse' },
]

// Get hotspot positions based on gender
// Convention: women have spouse on LEFT, men have spouse on RIGHT
export function getHotspotPositionsForGender(gender: 'male' | 'female' | ''): HotspotPosition[] {
  const spouseX = gender === 'male' ? 60 : -60  // Men: spouse right, Women: spouse left
  return [
    { type: 'parent', x: 0, y: -60, label: 'Parent' },
    { type: 'child', x: 0, y: 60, label: 'Child' },
    { type: 'spouse', x: spouseX, y: 0, label: 'Spouse' },
  ]
}

// Visual configuration for builder mode
export const BUILDER_CONFIG = {
  pendingNodeOpacity: 0.7,
  hotspotRadius: 14,
  hotspotActiveScale: 1.2,
  targetHighlightOpacity: 1,
  targetDimOpacity: 0.3,
  connectionLineWidth: 2,
  connectionLineDash: '6,4',
}

// Generation zone configuration
export const GENERATION_CONFIG = {
  zoneHeight: 200,           // Height of each generation zone in pixels
  zonePadding: 20,           // Padding within zones
  centerGeneration: 0,       // User's generation
  maxAncestorGen: -4,        // Max grandparents level (-4 = great-great-grandparents)
  maxDescendantGen: 4,       // Max children level (+4 = great-great-grandchildren)
}

// Generation labels for display
export const GENERATION_LABELS: Record<number, string> = {
  [-4]: 'Pra-pra-babe/dede',
  [-3]: 'Pra-babe/dede',
  [-2]: 'Babe/Dede',
  [-1]: 'Roditelji',
  [0]: 'Ti',
  [1]: 'Deca',
  [2]: 'Unuci',
  [3]: 'Praunuci',
  [4]: 'Čukununuci',
}

// Get label for a generation
export function getGenerationLabel(generation: number): string {
  return GENERATION_LABELS[generation] || `Generacija ${generation}`
}
