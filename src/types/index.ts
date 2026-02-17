// ============================================
// Name Formatting Utilities
// Names are stored in lowercase, formatted for display
// ============================================

/**
 * Normalize a name for storage (lowercase, trimmed)
 */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase()
}

/**
 * Capitalize a single word: "john" -> "John"
 */
export function capitalizeWord(word: string): string {
  if (!word) return ''
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

/**
 * Format a name with proper capitalization (handles multi-word names)
 * "john doe" -> "John Doe"
 * "mary-jane" -> "Mary-Jane"
 */
export function formatName(name: string): string {
  if (!name) return ''
  return name
    .split(/(\s+|-)/)  // Split by spaces or hyphens, keeping delimiters
    .map(part => {
      if (part === ' ' || part === '-') return part
      return capitalizeWord(part)
    })
    .join('')
}

/**
 * Format first name for display: "john" -> "John"
 */
export function formatFirstName(name: string): string {
  return formatName(name)
}

/**
 * Format last name for display: "smith" -> "Smith"
 */
export function formatLastName(name: string): string {
  return formatName(name)
}

/**
 * Format family name for display (uppercase): "smith" -> "SMITH"
 */
export function formatFamilyName(name: string): string {
  if (!name) return ''
  return name.trim().toUpperCase()
}

// ============================================
// Entity Definitions
// ============================================

// Family entity - represents a family lineage
export interface Family {
  id?: number
  name: string              // Family name stored in lowercase (e.g., "stefanovic")
  ownerId?: number          // User ID who owns/created this family tree
  founderId?: number        // Reference to the oldest known ancestor (Person id)
  founderName?: string      // Founder name if person not in system yet
  birthPlace?: string       // Geographic origin of the family
  description?: string      // Optional family history/notes
  createdAt: string
  updatedAt: string
}

// Person entity
export interface Person {
  id?: number
  firstName: string
  lastName: string
  nickname?: string  // Optional nickname/alias
  bio: string
  gender?: 'male' | 'female'  // Optional in type, required in AddPersonModal UI
  birthDate?: string
  deathDate?: string
  birthPlace?: string
  residenceLocation?: string  // Current/last residence for map positioning (e.g., "Paris, France")
  residenceLat?: number      // Cached latitude from geocoding
  residenceLng?: number      // Cached longitude from geocoding
  familyId?: number          // Reference to Family entity - determines family membership
  birthName?: string         // @deprecated - kept for backward compatibility, use familyId instead
  profilePictureTagId?: number
  // Social media profiles
  facebookUrl?: string
  instagramUrl?: string
  anecdotes: Anecdote[]
  // Tree position fields - user-controlled placement
  treeGeneration?: number    // Generation level: 0 = center, -1 = parents, -2 = grandparents, +1 = children, etc.
  treeOrder?: number         // Horizontal order within generation (0, 1, 2, ...)
  createdAt: string
  updatedAt: string
}

// Helper to get display name from Person (formatted for display)
export function getDisplayName(person: Person): string {
  const firstName = formatFirstName(person.firstName)
  const lastName = formatLastName(person.lastName)
  const fullName = `${firstName} ${lastName}`.trim()
  if (person.nickname) {
    return `${fullName} "${formatName(person.nickname)}"`
  }
  return fullName
}

// Helper to get short display name (just first name or nickname, formatted)
export function getShortName(person: Person): string {
  return formatName(person.nickname || person.firstName)
}

export interface Anecdote {
  id: string
  content: string
  source?: string
  date?: string
}

// Photo entity
export interface Photo {
  id?: number
  imageBlob: Blob
  thumbnailBlob?: Blob
  originalFilename: string
  dateTaken?: string
  dateApproximate?: boolean  // Flag if date is approximate (e.g., "~1950")
  yearOnly?: boolean         // Flag if only year is known
  dateUploaded: string
  location?: string
  description?: string
  width: number
  height: number
}

// Tag - links a person to a photo with face coordinates
export interface Tag {
  id?: number
  personId: number
  photoId: number
  // Rectangle coordinates as percentage (0-100) for responsive display
  x: number
  y: number
  width: number
  height: number
  croppedFaceBlob?: Blob
  createdAt: string
  // Auto-detection fields
  autoDetected?: boolean  // true if created by face detection
  confidence?: number     // 0-1 match confidence
}

// Face embedding for person recognition
export interface FaceEmbedding {
  id?: number
  personId: number
  embedding: number[]  // 512 floats for ArcFace model
  sourceTagId?: number  // Which tag this embedding came from
  createdAt: string
}

// Relationship between two people
export interface Relationship {
  id?: number
  personId1: number
  personId2: number
  type: RelationshipType
  createdAt: string
}

// Core relationship types (siblings, grandparents, etc. are inferred from parent/child/spouse)
export type RelationshipType =
  | 'parent'
  | 'child'
  | 'spouse'
  | 'godfather'
  | 'godchild'
  | 'friend'

// Inverse relationship mapping
export const inverseRelationship: Record<RelationshipType, RelationshipType> = {
  parent: 'child',
  child: 'parent',
  spouse: 'spouse',
  godfather: 'godchild',
  godchild: 'godfather',
  friend: 'friend',
}

// Relationship labels for display (from perspective of the person viewing)
// The type describes what the person IS, not what the other person is
// e.g., type 'child' means "I am a child of this person"
export const relationshipLabels: Record<RelationshipType, string> = {
  parent: 'Parent of',     // I am a parent of this person (they are my child)
  child: 'Child of',       // I am a child of this person (they are my parent)
  spouse: 'Spouse of',
  godfather: 'Godparent of', // I am a godparent of this person (they are my godchild)
  godchild: 'Godchild of',   // I am a godchild of this person (they are my godparent)
  friend: 'Friend of',
}

// Document types
export type DocumentType =
  | 'letter'       // Personal letter/correspondence
  | 'certificate'  // Birth, marriage, death certificates
  | 'story'        // Written story/memoir
  | 'note'         // Personal notes
  | 'record'       // Official records
  | 'newspaper'    // Newspaper clippings
  | 'other'        // Other documents

// Document type labels for display
export const documentTypeLabels: Record<DocumentType, string> = {
  letter: 'Letter',
  certificate: 'Certificate',
  story: 'Story',
  note: 'Note',
  record: 'Record',
  newspaper: 'Newspaper',
  other: 'Other',
}

// Life event types for timeline tracking
export type LifeEventType = 'birth' | 'school' | 'work' | 'marriage' | 'residence' | 'military' | 'death' | 'other'

// Life event labels for display
export const lifeEventLabels: Record<LifeEventType, string> = {
  birth: 'Birth',
  school: 'Education',
  work: 'Work',
  marriage: 'Marriage',
  residence: 'Residence',
  military: 'Military',
  death: 'Death',
  other: 'Other',
}

// Life event entity - tracks where a person lived at different life stages
export interface LifeEvent {
  id?: number
  personId: number
  type: LifeEventType
  title?: string           // optional custom title
  location: string         // place name
  lat?: number             // cached geocoding
  lng?: number
  yearStart: number        // year this event started
  yearEnd?: number         // year it ended (null = ongoing or single event)
  description?: string
  source?: 'auto' | 'manual' | 'seed'  // how this event was created
  createdAt: string
  updatedAt: string
}

// Document entity - personal records that complement the photo archive
export interface Document {
  id?: number
  title: string                    // Document title/name
  content?: string                 // Text content (for text documents)
  fileBlob?: Blob                  // Binary file (scanned image, PDF)
  thumbnailBlob?: Blob             // Preview thumbnail

  // Linking
  personIds: number[]              // Linked persons (many-to-many)
  familyName?: string              // Optional family grouping

  // Metadata
  type: DocumentType               // Type categorization
  date?: string                    // Document date (ISO) - can be approximate
  dateApproximate?: boolean        // Flag if date is approximate (e.g., "~1950")
  yearOnly?: boolean               // Flag if only year is known

  // System
  createdAt: string
  updatedAt: string
}
