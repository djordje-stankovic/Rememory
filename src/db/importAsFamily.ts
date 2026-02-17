/**
 * Import export data as a single unified family
 * This merges data into the existing database without clearing it
 */

import { db } from './index'
import { familyRepository } from './repositories/FamilyRepository'
import { familyAccessRepository } from './repositories/FamilyAccessRepository'
import type { ExportData } from './exportImport'

export interface ImportAsFamilyOptions {
  familyName: string
  familyDescription?: string
  includePhotos?: boolean  // Default: false (photos are large)
  grantAccessToUserId?: number  // User ID to grant owner access to
}

/**
 * Import export data as a unified family, merging into existing database
 * All persons will be assigned to the new family regardless of their original familyId
 */
export async function importAsFamily(
  data: ExportData,
  options: ImportAsFamilyOptions
): Promise<{ familyId: number; personCount: number; relationshipCount: number }> {
  const { familyName, familyDescription, includePhotos = false, grantAccessToUserId } = options

  // Validate data
  if (!data || !Array.isArray(data.persons) || !Array.isArray(data.relationships)) {
    throw new Error('Invalid export data format')
  }

  // Create the target family
  const family = await familyRepository.getOrCreate(familyName)
  const familyId = family.id!

  if (familyDescription) {
    await db.families.update(familyId, { description: familyDescription })
  }

  // ID mappings for cross-referencing
  const personIdMap = new Map<number, number>() // old id -> new id
  const photoIdMap = new Map<number, number>() // old id -> new id
  const tagIdMap = new Map<number, number>() // old id -> new id

  // Import persons - all assigned to the new family
  for (const person of data.persons) {
    const oldId = person.id!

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
      familyId, // Assign to the new unified family
      facebookUrl: (person as any).facebookUrl,
      instagramUrl: (person as any).instagramUrl,
      anecdotes: Array.isArray(person.anecdotes) ? [...person.anecdotes] : [],
      createdAt: person.createdAt,
      updatedAt: person.updatedAt
    })
    personIdMap.set(oldId, newId)
  }

  // Set the first person as founder
  const firstPersonNewId = personIdMap.get(data.persons[0]?.id!)
  if (firstPersonNewId) {
    await db.families.update(familyId, { founderId: firstPersonNewId })
  }

  // Import photos if requested
  if (includePhotos && data.photos && data.photos.length > 0) {
    for (const photo of data.photos) {
      const oldId = photo.id!

      // Convert base64 to blob
      const imageBlob = base64ToBlob((photo as any).imageBase64)
      const thumbnailBlob = (photo as any).thumbnailBase64
        ? base64ToBlob((photo as any).thumbnailBase64)
        : undefined

      const newId = await db.photos.add({
        imageBlob,
        thumbnailBlob,
        originalFilename: photo.originalFilename,
        dateTaken: photo.dateTaken,
        dateApproximate: photo.dateApproximate,
        yearOnly: photo.yearOnly,
        dateUploaded: photo.dateUploaded,
        location: photo.location,
        description: photo.description,
        width: photo.width,
        height: photo.height
      })
      photoIdMap.set(oldId, newId)
    }

    // Import tags if photos were imported
    if (data.tags && data.tags.length > 0) {
      for (const tag of data.tags) {
        const exportedTag = tag as any
        const newPersonId = personIdMap.get(exportedTag.personId)
        const newPhotoId = exportedTag.photoId === 0 ? 0 : photoIdMap.get(exportedTag.photoId)

        if (newPersonId !== undefined && newPhotoId !== undefined) {
          const croppedFaceBlob = exportedTag.croppedFaceBase64
            ? base64ToBlob(exportedTag.croppedFaceBase64)
            : undefined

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
    }
  }

  // Import relationships with updated IDs
  let relationshipCount = 0
  for (const rel of data.relationships) {
    const newPersonId1 = personIdMap.get(rel.personId1)
    const newPersonId2 = personIdMap.get(rel.personId2)

    if (newPersonId1 && newPersonId2) {
      await db.relationships.add({
        personId1: newPersonId1,
        personId2: newPersonId2,
        type: rel.type,
        createdAt: rel.createdAt
      })
      relationshipCount++
    }
  }

  // Grant owner access to the importing user
  if (grantAccessToUserId) {
    await familyAccessRepository.grant({
      userId: grantAccessToUserId,
      familyId,
      role: 'owner'
    })
  }

  return {
    familyId,
    personCount: personIdMap.size,
    relationshipCount
  }
}

// Helper: Convert base64 string to Blob
function base64ToBlob(base64: string, mimeType: string = 'image/jpeg'): Blob {
  const byteCharacters = atob(base64)
  const byteNumbers = new Array(byteCharacters.length)
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i)
  }
  const byteArray = new Uint8Array(byteNumbers)
  return new Blob([byteArray], { type: mimeType })
}

// Helper: Read and parse JSON file, returning the raw data
export function readExportFile(file: File): Promise<ExportData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string)
        resolve(data)
      } catch (err) {
        reject(new Error('Failed to parse JSON file'))
      }
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsText(file)
  })
}
