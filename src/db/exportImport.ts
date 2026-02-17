import { db } from './index'
import type { Person, Photo, Tag, Relationship, FaceEmbedding, Document, Family } from '../types'
import type { User, FamilyAccess, InviteCode } from '../types/user'

// Version for future compatibility
// v2: Original export format
// v3: Added documents and families tables
// v4: Added users, familyAccess, inviteCodes tables
const EXPORT_VERSION = 4

export interface ExportOptions {
  includeData: boolean      // persons, photos, tags, relationships
  includeEmbeddings: boolean
}

export interface ImportOptions {
  importData: boolean       // persons, photos, tags, relationships
  importEmbeddings: boolean
}

export interface ExportData {
  version: number
  exportedAt: string
  options: ExportOptions    // What was included in export
  persons: Person[]
  relationships: Relationship[]
  photos: ExportedPhoto[]
  tags: ExportedTag[]
  faceEmbeddings?: FaceEmbedding[]  // Optional for backwards compatibility
  documents?: ExportedDocument[]    // Added in v3
  families?: Family[]               // Added in v3
  users?: User[]                    // Added in v4
  familyAccess?: FamilyAccess[]     // Added in v4
  inviteCodes?: InviteCode[]        // Added in v4
}

interface ExportedPhoto extends Omit<Photo, 'imageBlob' | 'thumbnailBlob'> {
  imageBase64: string
  thumbnailBase64?: string
}

interface ExportedTag extends Omit<Tag, 'croppedFaceBlob'> {
  croppedFaceBase64?: string
}

interface ExportedDocument extends Omit<Document, 'fileBlob' | 'thumbnailBlob'> {
  fileBase64?: string
  fileMimeType?: string
  thumbnailBase64?: string
}

// Convert Blob to base64 string
async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const base64 = reader.result as string
      // Remove the data URL prefix (e.g., "data:image/jpeg;base64,")
      const base64Data = base64.split(',')[1]
      resolve(base64Data)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

// Convert base64 string back to Blob
function base64ToBlob(base64: string, mimeType: string = 'image/jpeg'): Blob {
  const byteCharacters = atob(base64)
  const byteNumbers = new Array(byteCharacters.length)
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i)
  }
  const byteArray = new Uint8Array(byteNumbers)
  return new Blob([byteArray], { type: mimeType })
}

// Export all data from the database
export async function exportAllData(options: ExportOptions = { includeData: true, includeEmbeddings: true }): Promise<ExportData> {
  let persons: Person[] = []
  let relationships: Relationship[] = []
  let exportedPhotos: ExportedPhoto[] = []
  let exportedTags: ExportedTag[] = []
  let faceEmbeddings: FaceEmbedding[] = []
  let exportedDocuments: ExportedDocument[] = []
  let families: Family[] = []
  let users: User[] = []
  let familyAccess: FamilyAccess[] = []
  let inviteCodes: InviteCode[] = []

  if (options.includeData) {
    persons = await db.persons.toArray()
    relationships = await db.relationships.toArray()
    families = await db.families.toArray()
    users = await db.users.toArray()
    familyAccess = await db.familyAccess.toArray()
    inviteCodes = await db.inviteCodes.toArray()
    const tags = await db.tags.toArray()
    const photos = await db.photos.toArray()
    const documents = await db.documents.toArray()

    // Convert photo blobs to base64
    exportedPhotos = await Promise.all(
      photos.map(async (photo) => {
        const imageBase64 = await blobToBase64(photo.imageBlob)
        const thumbnailBase64 = photo.thumbnailBlob
          ? await blobToBase64(photo.thumbnailBlob)
          : undefined

        // Remove blob fields and add base64 fields
        const { imageBlob, thumbnailBlob, ...photoData } = photo
        return {
          ...photoData,
          imageBase64,
          thumbnailBase64,
        }
      })
    )

    // Convert tag croppedFaceBlob to base64
    exportedTags = await Promise.all(
      tags.map(async (tag) => {
        const croppedFaceBase64 = tag.croppedFaceBlob
          ? await blobToBase64(tag.croppedFaceBlob)
          : undefined

        const { croppedFaceBlob, ...tagData } = tag
        return {
          ...tagData,
          croppedFaceBase64,
        }
      })
    )

    // Convert document blobs to base64
    exportedDocuments = await Promise.all(
      documents.map(async (doc) => {
        const fileBase64 = doc.fileBlob
          ? await blobToBase64(doc.fileBlob)
          : undefined
        const fileMimeType = doc.fileBlob?.type
        const thumbnailBase64 = doc.thumbnailBlob
          ? await blobToBase64(doc.thumbnailBlob)
          : undefined

        const { fileBlob, thumbnailBlob, ...docData } = doc
        return {
          ...docData,
          fileBase64,
          fileMimeType,
          thumbnailBase64,
        }
      })
    )
  }

  if (options.includeEmbeddings) {
    faceEmbeddings = await db.faceEmbeddings.toArray()
  }

  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    options,
    persons,
    relationships,
    photos: exportedPhotos,
    tags: exportedTags,
    faceEmbeddings: options.includeEmbeddings ? faceEmbeddings : undefined,
    documents: exportedDocuments,
    families,
    users,
    familyAccess,
    inviteCodes,
  }
}

// Download export data as JSON file
export async function downloadExport(options: ExportOptions = { includeData: true, includeEmbeddings: true }): Promise<void> {
  const data = await exportAllData(options)
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)

  const timestamp = new Date().toISOString().split('T')[0]
  const suffix = options.includeEmbeddings ? '' : '-no-embeddings'
  const filename = `rememory-export-${timestamp}${suffix}.json`

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// Validate import data structure
function validateImportData(data: any): data is ExportData {
  if (!data || typeof data !== 'object') return false
  if (typeof data.version !== 'number') return false
  if (!Array.isArray(data.persons)) return false
  if (!Array.isArray(data.relationships)) return false
  if (!Array.isArray(data.photos)) return false
  if (!Array.isArray(data.tags)) return false
  return true
}

// Import data into the database
export async function importData(data: ExportData, options: ImportOptions = { importData: true, importEmbeddings: true }): Promise<void> {
  console.log('=== IMPORT STARTED ===', { persons: data.persons.length, families: data.families?.length })
  if (!validateImportData(data)) {
    throw new Error('Invalid import file format')
  }

  // Clear existing data based on options
  await db.transaction('rw', [db.persons, db.photos, db.tags, db.relationships, db.faceEmbeddings, db.documents, db.families, db.users, db.familyAccess, db.inviteCodes], async () => {
    if (options.importData) {
      await db.persons.clear()
      await db.photos.clear()
      await db.tags.clear()
      await db.relationships.clear()
      await db.documents.clear()
      await db.families.clear()
      await db.users.clear()
      await db.familyAccess.clear()
      await db.inviteCodes.clear()
    }
    if (options.importEmbeddings) {
      await db.faceEmbeddings.clear()
    }
  })

  // ID mappings for cross-referencing
  const personIdMap = new Map<number, number>() // old id -> new id
  const photoIdMap = new Map<number, number>() // old id -> new id
  const tagIdMap = new Map<number, number>() // old id -> new id
  const familyIdMap = new Map<number, number>() // old id -> new id
  const userIdMap = new Map<number, number>() // old id -> new id

  // Import data (persons, photos, tags, relationships, documents, families)
  if (options.importData) {
    // Import families first (persons reference familyId)
    if (data.families) {
      for (const family of data.families) {
        const oldId = family.id!
        // Explicitly construct clean object for Safari/iOS compatibility
        const newId = await db.families.add({
          name: family.name,
          founderId: undefined, // Will be updated after persons are imported
          founderName: family.founderName,
          birthPlace: family.birthPlace,
          description: family.description,
          createdAt: family.createdAt,
          updatedAt: family.updatedAt
        })
        familyIdMap.set(oldId, newId)
      }
    }

    // Import persons (without id to let Dexie auto-generate)
    for (const person of data.persons) {
      const oldId = person.id!
      // Map familyId to new ID if it exists
      const newFamilyId = person.familyId ? familyIdMap.get(person.familyId) : undefined
      // Explicitly construct clean object for Safari/iOS compatibility
      const newId = await db.persons.add({
        firstName: person.firstName,
        lastName: person.lastName,
        nickname: person.nickname,
        bio: person.bio || '',
        gender: person.gender,
        birthDate: person.birthDate,
        deathDate: person.deathDate,
        birthPlace: person.birthPlace,
        birthName: person.birthName,
        residenceLocation: person.residenceLocation,
        residenceLat: person.residenceLat,
        residenceLng: person.residenceLng,
        familyId: newFamilyId,
        treeGeneration: person.treeGeneration,
        treeOrder: person.treeOrder,
        facebookUrl: person.facebookUrl,
        instagramUrl: person.instagramUrl,
        anecdotes: Array.isArray(person.anecdotes) ? [...person.anecdotes] : [],
        createdAt: person.createdAt,
        updatedAt: person.updatedAt
      })
      personIdMap.set(oldId, newId)
    }

    // Update family founderId with new person IDs
    if (data.families) {
      for (const family of data.families) {
        if (family.founderId) {
          const newFounderId = personIdMap.get(family.founderId)
          const newFamilyId = familyIdMap.get(family.id!)
          if (newFounderId && newFamilyId) {
            await db.families.update(newFamilyId, { founderId: newFounderId })
          }
        }
      }
    }

    // Import photos with blob conversion
    for (const photo of data.photos) {
      const oldId = photo.id!
      const imageBlob = base64ToBlob(photo.imageBase64)
      const thumbnailBlob = photo.thumbnailBase64 ? base64ToBlob(photo.thumbnailBase64) : undefined

      // Explicitly construct clean object for Safari/iOS compatibility
      const newId = await db.photos.add({
        imageBlob,
        thumbnailBlob,
        originalFilename: photo.originalFilename,
        dateTaken: photo.dateTaken,
        dateUploaded: photo.dateUploaded,
        location: photo.location,
        description: photo.description,
        width: photo.width,
        height: photo.height
      })
      photoIdMap.set(oldId, newId)
    }

    // Import tags with updated IDs and blob conversion
    for (const tag of data.tags) {
      const exportedTag = tag as ExportedTag & { id?: number }
      const newPersonId = personIdMap.get(exportedTag.personId)
      // photoId: 0 is a special marker for profile-only pictures
      const newPhotoId = exportedTag.photoId === 0 ? 0 : photoIdMap.get(exportedTag.photoId)

      if (newPersonId !== undefined && newPhotoId !== undefined) {
        const croppedFaceBlob = exportedTag.croppedFaceBase64
          ? base64ToBlob(exportedTag.croppedFaceBase64)
          : undefined

        // Explicitly construct clean object for Safari/iOS compatibility
        const newTagId = await db.tags.add({
          personId: newPersonId,
          photoId: newPhotoId,
          x: exportedTag.x,
          y: exportedTag.y,
          width: exportedTag.width,
          height: exportedTag.height,
          croppedFaceBlob,
          createdAt: exportedTag.createdAt,
          autoDetected: exportedTag.autoDetected,
          confidence: exportedTag.confidence
        })

        if (exportedTag.id !== undefined) {
          tagIdMap.set(exportedTag.id, newTagId)
        }
      }
    }

    // Update person profilePictureTagId with new tag IDs
    for (const person of data.persons) {
      if (person.profilePictureTagId) {
        const newTagId = tagIdMap.get(person.profilePictureTagId)
        const newPersonId = personIdMap.get(person.id!)
        if (newTagId && newPersonId) {
          await db.persons.update(newPersonId, { profilePictureTagId: newTagId })
        }
      }
    }

    // Import relationships with updated IDs
    for (const rel of data.relationships) {
      const newPersonId1 = personIdMap.get(rel.personId1)
      const newPersonId2 = personIdMap.get(rel.personId2)

      if (newPersonId1 && newPersonId2) {
        // Explicitly construct clean object for Safari/iOS compatibility
        await db.relationships.add({
          personId1: newPersonId1,
          personId2: newPersonId2,
          type: rel.type,
          createdAt: rel.createdAt
        })
      }
    }

    // Import documents with updated personIds (added in v3)
    if (data.documents) {
      for (const doc of data.documents) {
        const exportedDoc = doc as ExportedDocument & { id?: number }

        // Map personIds to new IDs
        const newPersonIds = exportedDoc.personIds
          .map(oldId => personIdMap.get(oldId))
          .filter((id): id is number => id !== undefined)

        const fileBlob = exportedDoc.fileBase64
          ? base64ToBlob(exportedDoc.fileBase64, exportedDoc.fileMimeType || 'application/octet-stream')
          : undefined
        const thumbnailBlob = exportedDoc.thumbnailBase64
          ? base64ToBlob(exportedDoc.thumbnailBase64)
          : undefined

        // Explicitly construct clean object for Safari/iOS compatibility
        await db.documents.add({
          title: exportedDoc.title,
          content: exportedDoc.content,
          fileBlob,
          thumbnailBlob,
          personIds: newPersonIds,
          familyName: exportedDoc.familyName,
          type: exportedDoc.type,
          date: exportedDoc.date,
          dateApproximate: exportedDoc.dateApproximate,
          yearOnly: exportedDoc.yearOnly,
          createdAt: exportedDoc.createdAt,
          updatedAt: exportedDoc.updatedAt
        })
      }
    }

    // Import users (added in v4)
    if (data.users) {
      for (const user of data.users) {
        const oldId = user.id!
        // Map personId to new ID if it exists
        const newPersonId = user.personId ? personIdMap.get(user.personId) : undefined
        // Explicitly construct clean object for Safari/iOS compatibility
        const newId = await db.users.add({
          email: user.email,
          passwordHash: user.passwordHash,
          displayName: user.displayName,
          personId: newPersonId,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt
        })
        userIdMap.set(oldId, newId)
      }
    }

    // Import family access (added in v4)
    if (data.familyAccess) {
      for (const access of data.familyAccess) {
        const newUserId = userIdMap.get(access.userId)
        const newFamilyId = familyIdMap.get(access.familyId)
        const newGrantedBy = access.grantedBy ? userIdMap.get(access.grantedBy) : undefined

        if (newUserId && newFamilyId) {
          // Explicitly construct clean object for Safari/iOS compatibility
          await db.familyAccess.add({
            userId: newUserId,
            familyId: newFamilyId,
            role: access.role,
            grantedBy: newGrantedBy,
            createdAt: access.createdAt
          })
        }
      }
    }

    // Import invite codes (added in v4)
    if (data.inviteCodes) {
      for (const invite of data.inviteCodes) {
        const newFamilyId = familyIdMap.get(invite.familyId)
        const newCreatedBy = userIdMap.get(invite.createdBy)
        const newUsedBy = invite.usedBy ? userIdMap.get(invite.usedBy) : undefined

        if (newFamilyId && newCreatedBy) {
          // Explicitly construct clean object for Safari/iOS compatibility
          await db.inviteCodes.add({
            code: invite.code,
            familyId: newFamilyId,
            createdBy: newCreatedBy,
            role: invite.role,
            usedBy: newUsedBy,
            expiresAt: invite.expiresAt,
            createdAt: invite.createdAt
          })
        }
      }
    }

    // Always recompute treeGeneration/treeOrder from relationships on import
    // This ensures correct layout even if the export had stale/wrong values
    const importedFamilyIds = new Set(familyIdMap.values())
    for (const newFamilyId of importedFamilyIds) {
      const familyMembers = await db.persons.where('familyId').equals(newFamilyId).toArray()
      if (familyMembers.length > 0) {
        console.log(`[import] Repairing generations for family ${newFamilyId} (${familyMembers.length} members)`)
        await repairFamilyGenerationsForImport(newFamilyId)
      }
    }
  }

  // Import face embeddings with updated IDs (if present in export and requested)
  if (options.importEmbeddings && data.faceEmbeddings) {
    for (const emb of data.faceEmbeddings) {
      const newPersonId = personIdMap.get(emb.personId)
      const newSourceTagId = emb.sourceTagId ? tagIdMap.get(emb.sourceTagId) : undefined

      if (newPersonId) {
        // Explicitly construct clean object for Safari/iOS compatibility
        await db.faceEmbeddings.add({
          personId: newPersonId,
          embedding: Array.isArray(emb.embedding) ? [...emb.embedding] : [],
          sourceTagId: newSourceTagId,
          createdAt: emb.createdAt
        })
      }
    }
  }
}

/**
 * Compute treeGeneration and treeOrder from relationships for a family during import.
 * Algorithm: iterative relaxation — ensures child.gen >= max(parent gens) + 1
 * and spouses share the same generation. This correctly handles children with
 * parents at different generations (unlike BFS which uses shortest path).
 */
async function repairFamilyGenerationsForImport(familyId: number) {
  const familyMembers = await db.persons.where('familyId').equals(familyId).toArray()
  if (familyMembers.length === 0) return

  const familyIdSet = new Set(familyMembers.map(p => p.id).filter((id): id is number => id != null))
  const allRels = await db.relationships.toArray()

  // Build parent->child and spouse maps
  const parentToChildren = new Map<number, Set<number>>()
  const childToParents = new Map<number, Set<number>>()
  const spouseMap = new Map<number, Set<number>>()

  for (const rel of allRels) {
    if (rel.type === 'spouse') {
      if (familyIdSet.has(rel.personId1) || familyIdSet.has(rel.personId2)) {
        if (!spouseMap.has(rel.personId1)) spouseMap.set(rel.personId1, new Set())
        if (!spouseMap.has(rel.personId2)) spouseMap.set(rel.personId2, new Set())
        spouseMap.get(rel.personId1)!.add(rel.personId2)
        spouseMap.get(rel.personId2)!.add(rel.personId1)
      }
    } else if (rel.type === 'parent' || rel.type === 'child') {
      const parentId = rel.type === 'parent' ? rel.personId1 : rel.personId2
      const childId = rel.type === 'parent' ? rel.personId2 : rel.personId1

      if (!parentToChildren.has(parentId)) parentToChildren.set(parentId, new Set())
      parentToChildren.get(parentId)!.add(childId)
      if (!childToParents.has(childId)) childToParents.set(childId, new Set())
      childToParents.get(childId)!.add(parentId)
    }
  }

  console.log(`[repair] Family ${familyId}: ${familyMembers.length} members`)
  console.log(`[repair] Relationships: ${parentToChildren.size} parents, ${spouseMap.size} spouse links`)

  // Initialize everyone at generation 0
  const generationMap = new Map<number, number>()
  for (const member of familyMembers) {
    if (member.id) generationMap.set(member.id, 0)
  }

  // Iterative relaxation: push children down and equalize spouses until stable
  // Rule 1: child.gen >= max(parent.gen for parents in family) + 1
  // Rule 2: spouses share the same (max) generation
  let changed = true
  let iterations = 0

  while (changed && iterations < 100) {
    changed = false
    iterations++

    for (const member of familyMembers) {
      if (!member.id) continue
      let currentGen = generationMap.get(member.id)!

      // Rule 1: check parent constraint
      const parents = childToParents.get(member.id)
      if (parents) {
        let maxParentGen = -1
        for (const parentId of parents) {
          if (familyIdSet.has(parentId) && generationMap.has(parentId)) {
            maxParentGen = Math.max(maxParentGen, generationMap.get(parentId)!)
          }
        }
        if (maxParentGen >= 0) {
          const minChildGen = maxParentGen + 1
          if (currentGen < minChildGen) {
            generationMap.set(member.id, minChildGen)
            currentGen = minChildGen
            changed = true
          }
        }
      }

      // Rule 2: spouses must share the same generation (use the max)
      const spouses = spouseMap.get(member.id)
      if (spouses) {
        for (const spouseId of spouses) {
          if (familyIdSet.has(spouseId) && generationMap.has(spouseId)) {
            const spouseGen = generationMap.get(spouseId)!
            if (spouseGen < currentGen) {
              generationMap.set(spouseId, currentGen)
              changed = true
            }
          }
        }
      }
    }
  }

  console.log(`[repair] Converged in ${iterations} iterations`)

  // Log generation assignment
  for (const member of familyMembers) {
    if (member.id) {
      console.log(`[repair]   ${member.firstName} ${member.lastName} -> gen ${generationMap.get(member.id)}`)
    }
  }

  // Calculate treeOrder: sort by birth date within each generation, group spouses
  const genGroups = new Map<number, number[]>()
  for (const [pid, gen] of generationMap) {
    if (!genGroups.has(gen)) genGroups.set(gen, [])
    genGroups.get(gen)!.push(pid)
  }

  const orderMap = new Map<number, number>()
  for (const [, pids] of genGroups) {
    const sorted = [...pids].sort((a, b) => {
      const personA = familyMembers.find(p => p.id === a)
      const personB = familyMembers.find(p => p.id === b)
      if (!personA?.birthDate && !personB?.birthDate) return 0
      if (!personA?.birthDate) return 1
      if (!personB?.birthDate) return -1
      return personA.birthDate.localeCompare(personB.birthDate)
    })

    // Group spouses together
    const ordered: number[] = []
    const placed = new Set<number>()
    for (const pid of sorted) {
      if (placed.has(pid)) continue
      ordered.push(pid)
      placed.add(pid)
      const spouses = spouseMap.get(pid) || new Set()
      for (const spouseId of spouses) {
        if (!placed.has(spouseId) && pids.includes(spouseId)) {
          ordered.push(spouseId)
          placed.add(spouseId)
        }
      }
    }

    for (let i = 0; i < ordered.length; i++) {
      orderMap.set(ordered[i], i)
    }
  }

  // Update database
  for (const member of familyMembers) {
    if (!member.id) continue
    const newGen = generationMap.get(member.id) ?? 0
    const newOrder = orderMap.get(member.id) ?? 0
    await db.persons.update(member.id, {
      treeGeneration: newGen,
      treeOrder: newOrder
    })
  }

  console.log(`[repair] Done: updated ${familyMembers.length} persons in family ${familyId}`)
}

// Read and parse JSON file
export function readJsonFile(file: File): Promise<ExportData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string)
        if (!validateImportData(data)) {
          reject(new Error('Invalid import file format'))
          return
        }
        resolve(data)
      } catch (err) {
        reject(new Error('Failed to parse JSON file'))
      }
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsText(file)
  })
}

// Get database statistics
export async function getDatabaseStats() {
  const [personsCount, photosCount, tagsCount, relationshipsCount, faceEmbeddingsCount, documentsCount, familiesCount, usersCount, familyAccessCount, inviteCodesCount] = await Promise.all([
    db.persons.count(),
    db.photos.count(),
    db.tags.count(),
    db.relationships.count(),
    db.faceEmbeddings.count(),
    db.documents.count(),
    db.families.count(),
    db.users.count(),
    db.familyAccess.count(),
    db.inviteCodes.count(),
  ])

  return {
    persons: personsCount,
    photos: photosCount,
    tags: tagsCount,
    relationships: relationshipsCount,
    faceEmbeddings: faceEmbeddingsCount,
    documents: documentsCount,
    families: familiesCount,
    users: usersCount,
    familyAccess: familyAccessCount,
    inviteCodes: inviteCodesCount,
  }
}

// Clear all data
export async function clearAllData(): Promise<void> {
  await db.transaction('rw', [db.persons, db.photos, db.tags, db.relationships, db.faceEmbeddings, db.documents, db.families, db.users, db.familyAccess, db.inviteCodes], async () => {
    await db.persons.clear()
    await db.photos.clear()
    await db.tags.clear()
    await db.relationships.clear()
    await db.faceEmbeddings.clear()
    await db.documents.clear()
    await db.families.clear()
    await db.users.clear()
    await db.familyAccess.clear()
    await db.inviteCodes.clear()
  })
}
