import { db } from '../index'
import type { Relationship, RelationshipType } from '../../types'
import { inverseRelationship } from '../../types'
import { personRepository } from './PersonRepository'
import { familyRepository } from './FamilyRepository'

export const relationshipRepository = {
  // Get all relationships for a person
  async getByPersonId(personId: number): Promise<Relationship[]> {
    return db.relationships
      .where('personId1')
      .equals(personId)
      .or('personId2')
      .equals(personId)
      .toArray()
  },

  // Get the other person in a relationship
  getOtherPersonId(relationship: Relationship, currentPersonId: number): number {
    return relationship.personId1 === currentPersonId
      ? relationship.personId2
      : relationship.personId1
  },

  // Get relationship type from perspective of current person
  getRelationshipLabel(relationship: Relationship, currentPersonId: number): RelationshipType {
    if (relationship.personId1 === currentPersonId) {
      return relationship.type
    } else {
      return inverseRelationship[relationship.type]
    }
  },

  // Create a new relationship
  async create(
    personId1: number,
    personId2: number,
    type: RelationshipType
  ): Promise<number> {
    // Check if relationship already exists
    const existing = await db.relationships
      .where('personId1')
      .equals(personId1)
      .and((r) => r.personId2 === personId2)
      .first()

    if (existing) {
      throw new Error('Relationship already exists')
    }

    // Also check reverse
    const existingReverse = await db.relationships
      .where('personId1')
      .equals(personId2)
      .and((r) => r.personId2 === personId1)
      .first()

    if (existingReverse) {
      throw new Error('Relationship already exists')
    }

    const relationshipId = await db.relationships.add({
      personId1,
      personId2,
      type,
      createdAt: new Date().toISOString(),
    } as Relationship)

    // Auto-update family founder when a father is added
    // Relationship semantics: personId1 IS [type] OF personId2
    // - type='parent': personId1 is parent OF personId2 (personId2 is the child)
    // - type='child': personId1 is child OF personId2 (personId1 is the child)
    if (type === 'parent') {
      // personId1 is the parent, personId2 is the child
      await this.maybeUpdateFamilyFounder(personId2, personId1)
    } else if (type === 'child') {
      // personId1 is the child, personId2 is the parent
      await this.maybeUpdateFamilyFounder(personId1, personId2)
    }

    return relationshipId
  },

  // Check if adding a parent requires updating the family founder
  async maybeUpdateFamilyFounder(childId: number, parentId: number): Promise<void> {
    const parent = await personRepository.getById(parentId)
    const child = await personRepository.getById(childId)

    // Only care about male parents (fathers) for patrilineal founder tracking
    if (!parent || parent.gender !== 'male') {
      return
    }

    if (!child?.familyId) {
      return
    }

    // Get the family
    const family = await familyRepository.getById(child.familyId)
    if (!family) {
      return
    }

    // Check if the child is the current founder
    if (family.founderId !== childId) {
      // Child is not the founder, check if parent should become founder
      // Only if parent is an ancestor of the current founder
      return
    }

    // Child is the founder - the father (or oldest ancestor) should become the new founder
    const oldestAncestor = await personRepository.getOldestPatrilinealAncestor(childId)
    const newFounderId = oldestAncestor?.id || parentId

    console.log('[Relationship] Updating family founder:', {
      familyId: child.familyId,
      familyName: family.name,
      oldFounder: childId,
      newFounder: newFounderId
    })

    // Update the parent to be in the same family
    if (parent.familyId !== child.familyId) {
      await personRepository.update(parentId, { familyId: child.familyId })
    }

    // Update the family founder
    await familyRepository.updateFounder(child.familyId, newFounderId)
  },

  // Delete a relationship
  async delete(id: number): Promise<void> {
    await db.relationships.delete(id)
  },

  // Get all relationships
  async getAll(): Promise<Relationship[]> {
    return db.relationships.toArray()
  },

  // Get relationships with person details for graph visualization
  async getAllWithPersons() {
    const relationships = await db.relationships.toArray()
    const persons = await db.persons.toArray()
    return { relationships, persons }
  },
}
