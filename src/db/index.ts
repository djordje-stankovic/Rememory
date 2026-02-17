import Dexie, { type Table } from 'dexie'
import type { Person, Photo, Tag, Relationship, FaceEmbedding, Document, Family, LifeEvent } from '../types'
import type { User, FamilyAccess, InviteCode } from '../types/user'

export class KeepMemoriesDB extends Dexie {
  persons!: Table<Person>
  photos!: Table<Photo>
  tags!: Table<Tag>
  relationships!: Table<Relationship>
  faceEmbeddings!: Table<FaceEmbedding>
  documents!: Table<Document>
  families!: Table<Family>
  users!: Table<User>
  familyAccess!: Table<FamilyAccess>
  inviteCodes!: Table<InviteCode>
  lifeEvents!: Table<LifeEvent>

  constructor() {
    super('KeepMemoriesDB')

    this.version(1).stores({
      // '++id' = auto-incrementing primary key
      // Other fields are indexed for querying
      persons: '++id, name, birthDate, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
    })

    // Version 2: Add faceEmbeddings table
    this.version(2).stores({
      persons: '++id, name, birthDate, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
    })

    // Version 3: Add documents table
    this.version(3).stores({
      persons: '++id, name, birthDate, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
    })

    // Version 4: Add residenceLocation to persons for map view
    this.version(4).stores({
      persons: '++id, name, birthDate, residenceLocation, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
    })

    // Version 5: Add residenceLat/residenceLng to cache geocoding results
    this.version(5).stores({
      persons: '++id, name, birthDate, residenceLocation, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
    })

    // Version 6: Migrate from single 'name' field to firstName/lastName/nickname
    this.version(6).stores({
      persons: '++id, firstName, lastName, birthDate, residenceLocation, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
    }).upgrade(tx => {
      // Migrate existing persons from 'name' to 'firstName'/'lastName'
      return tx.table('persons').toCollection().modify(person => {
        // Only migrate if using old schema (has 'name' but not 'firstName')
        if ((person as any).name && !person.firstName) {
          const nameParts = ((person as any).name as string).trim().split(' ')
          person.firstName = nameParts[0] || ''
          person.lastName = nameParts.slice(1).join(' ') || nameParts[0] || ''
          delete (person as any).name
        }
      })
    })

    // Version 7: Add families table and familyId to persons
    this.version(7).stores({
      persons: '++id, firstName, lastName, birthDate, residenceLocation, familyId, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
      families: '++id, name, founderId, birthPlace, createdAt',
    })

    // Version 8: Migrate existing birthName values to Family entities
    this.version(8).stores({
      persons: '++id, firstName, lastName, birthDate, residenceLocation, familyId, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
      families: '++id, name, founderId, birthPlace, createdAt',
    }).upgrade(async tx => {
      // Migrate existing birthName values to Family entities
      const persons = await tx.table('persons').toArray()
      const familiesTable = tx.table('families')
      const personsTable = tx.table('persons')

      // Check if families already exist (in case migration already ran)
      const existingFamilies = await familiesTable.toArray()
      if (existingFamilies.length > 0) {
        return // Migration already done
      }

      // Collect unique birthNames
      const birthNameMap = new Map<string, number>() // birthName -> familyId

      for (const person of persons) {
        if (person.birthName && !birthNameMap.has(person.birthName)) {
          const now = new Date().toISOString()
          const familyId = await familiesTable.add({
            name: person.birthName.toUpperCase(),
            createdAt: now,
            updatedAt: now,
          })
          birthNameMap.set(person.birthName, familyId as number)
        }
      }

      // Update persons with familyId
      for (const person of persons) {
        if (person.birthName && !person.familyId) {
          const familyId = birthNameMap.get(person.birthName)
          if (familyId) {
            await personsTable.update(person.id, { familyId })
          }
        }
      }
    })

    // Version 9: Add user management tables (users, familyAccess, inviteCodes)
    this.version(9).stores({
      persons: '++id, firstName, lastName, birthDate, residenceLocation, familyId, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
      families: '++id, name, founderId, birthPlace, createdAt',
      users: '++id, email, personId, createdAt',
      familyAccess: '++id, userId, familyId, role, [userId+familyId]',
      inviteCodes: '++id, code, familyId, createdBy, usedBy',
    })

    // Version 10: Add lifeEvents table for tracking person locations over time
    this.version(10).stores({
      persons: '++id, firstName, lastName, birthDate, residenceLocation, familyId, createdAt',
      photos: '++id, dateTaken, dateUploaded, location',
      tags: '++id, personId, photoId, [personId+photoId]',
      relationships: '++id, personId1, personId2, type, [personId1+type], [personId2+type]',
      faceEmbeddings: '++id, personId, sourceTagId',
      documents: '++id, type, date, familyName, createdAt, *personIds',
      families: '++id, name, founderId, birthPlace, createdAt',
      users: '++id, email, personId, createdAt',
      familyAccess: '++id, userId, familyId, role, [userId+familyId]',
      inviteCodes: '++id, code, familyId, createdBy, usedBy',
      lifeEvents: '++id, personId, type, yearStart, [personId+type]',
    })
  }
}

export const db = new KeepMemoriesDB()

// Seed default admin account if no users exist, or fix old "admin" account
export async function seedDefaultAdmin(): Promise<void> {
  try {
    const { hashPassword } = await import('../types/user')
    const now = new Date().toISOString()

    // Check for old "admin" user without email format and update it
    const allUsers = await db.users.toArray()
    const oldAdmin = allUsers.find(u => u.email === 'admin')

    if (oldAdmin) {
      const passwordHash = await hashPassword('test')
      await db.users.update(oldAdmin.id!, {
        email: 'admin@email.com',
        passwordHash,
        updatedAt: now,
      })
      console.log('Updated admin account to admin@email.com')
      return
    }

    // Create new admin if no users exist
    if (allUsers.length === 0) {
      const passwordHash = await hashPassword('test')

      await db.users.add({
        email: 'admin@email.com',
        passwordHash,
        displayName: 'Admin',
        createdAt: now,
        updatedAt: now,
      })
      console.log('Default admin account created (login: admin@email.com, password: test)')
    }
  } catch (error) {
    console.error('Failed to seed default admin:', error)
  }
}
