import { liveQuery } from 'dexie'
import { db } from '../index'
import type { Person } from '../../types'
import { getDisplayName, normalizeName } from '../../types'

// Helper to normalize person name fields for storage
function normalizePersonNames(person: Partial<Person>): Partial<Person> {
  const normalized = { ...person }
  if (normalized.firstName !== undefined) {
    normalized.firstName = normalizeName(normalized.firstName)
  }
  if (normalized.lastName !== undefined) {
    normalized.lastName = normalizeName(normalized.lastName)
  }
  if (normalized.nickname !== undefined && normalized.nickname) {
    normalized.nickname = normalizeName(normalized.nickname)
  }
  return normalized
}

export const personRepository = {
  // Get all persons as reactive query
  observeAll() {
    return liveQuery(() => db.persons.orderBy('lastName').toArray())
  },

  // Get person by ID
  async getById(id: number): Promise<Person | undefined> {
    return db.persons.get(id)
  },

  // Get person with all related data
  async getWithDetails(id: number) {
    const person = await db.persons.get(id)
    if (!person) return null

    const tags = await db.tags.where('personId').equals(id).toArray()
    const photoIds = tags.map((t) => t.photoId)
    const photos = await db.photos.where('id').anyOf(photoIds).toArray()
    const relationships = await db.relationships
      .where('personId1')
      .equals(id)
      .or('personId2')
      .equals(id)
      .toArray()

    return { person, tags, photos, relationships }
  },

  // Create a new person
  async create(person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>): Promise<number> {
    const now = new Date().toISOString()
    const normalizedPerson = normalizePersonNames(person)
    return db.persons.add({
      ...normalizedPerson,
      anecdotes: person.anecdotes || [],
      createdAt: now,
      updatedAt: now,
    } as Person)
  },

  // Update a person
  async update(id: number, updates: Partial<Person>): Promise<number> {
    const normalizedUpdates = normalizePersonNames(updates)
    return db.persons.update(id, {
      ...normalizedUpdates,
      updatedAt: new Date().toISOString(),
    })
  },

  // Delete a person and their related data
  async delete(id: number): Promise<void> {
    await db.transaction('rw', [db.persons, db.tags, db.relationships, db.lifeEvents], async () => {
      await db.tags.where('personId').equals(id).delete()
      await db.relationships
        .where('personId1')
        .equals(id)
        .or('personId2')
        .equals(id)
        .delete()
      await db.lifeEvents.where('personId').equals(id).delete()
      await db.persons.delete(id)
    })
  },

  // Search persons by name
  async search(query: string): Promise<Person[]> {
    const lowered = query.toLowerCase()
    return db.persons.filter((p) => getDisplayName(p).toLowerCase().includes(lowered)).toArray()
  },

  // Get all persons
  async getAll(): Promise<Person[]> {
    return db.persons.orderBy('lastName').toArray()
  },

  // Get the father of a person (male parent)
  async getFather(personId: number): Promise<Person | null> {
    // Find parent-child relationship where this person is the child
    const relationships = await db.relationships
      .where('personId1').equals(personId)
      .or('personId2').equals(personId)
      .toArray()

    for (const rel of relationships) {
      // In 'parent' type: personId1 is child, personId2 is parent
      // In 'child' type: personId1 is parent, personId2 is child
      let parentId: number | null = null

      if (rel.type === 'parent' && rel.personId1 === personId) {
        parentId = rel.personId2
      } else if (rel.type === 'child' && rel.personId2 === personId) {
        parentId = rel.personId1
      }

      if (parentId) {
        const parent = await db.persons.get(parentId)
        if (parent?.gender === 'male') {
          return parent
        }
      }
    }
    return null
  },

  // Find the oldest ancestor in the patrilineal line (father's father's father...)
  async getOldestPatrilinealAncestor(personId: number): Promise<Person | null> {
    let currentId = personId
    let oldestAncestor: Person | null = null

    // Walk up the tree following fathers
    while (true) {
      const father = await this.getFather(currentId)
      if (!father || !father.id) {
        break
      }
      oldestAncestor = father
      currentId = father.id
    }

    return oldestAncestor
  },
}
