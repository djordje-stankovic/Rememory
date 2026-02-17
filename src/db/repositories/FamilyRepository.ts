import { liveQuery } from 'dexie'
import { db } from '../index'
import type { Family, Person } from '../../types'
import { normalizeName } from '../../types'

export const familyRepository = {
  // Get all families as reactive query
  observeAll() {
    return liveQuery(() => db.families.orderBy('name').toArray())
  },

  // Get family by ID
  async getById(id: number): Promise<Family | undefined> {
    return db.families.get(id)
  },

  // Get family by name (case-insensitive)
  async getByName(name: string): Promise<Family | undefined> {
    const normalizedName = normalizeName(name)
    return db.families.where('name').equalsIgnoreCase(normalizedName).first()
  },

  // Get family with founder details
  async getWithFounder(id: number): Promise<{ family: Family; founder: Person | null } | null> {
    const family = await db.families.get(id)
    if (!family) return null

    let founder: Person | null = null
    if (family.founderId) {
      founder = (await db.persons.get(family.founderId)) || null
    }

    return { family, founder }
  },

  // Create a new family
  async create(family: Omit<Family, 'id' | 'createdAt' | 'updatedAt'>): Promise<number> {
    const now = new Date().toISOString()
    return db.families.add({
      ...family,
      name: normalizeName(family.name), // Store in lowercase
      createdAt: now,
      updatedAt: now,
    } as Family)
  },

  // Update a family
  async update(id: number, updates: Partial<Family>): Promise<number> {
    const updateData = { ...updates, updatedAt: new Date().toISOString() }
    if (updates.name) {
      updateData.name = normalizeName(updates.name)
    }
    return db.families.update(id, updateData)
  },

  // Delete a family (does not delete associated persons)
  async delete(id: number): Promise<void> {
    await db.families.delete(id)
  },

  // Search families by name
  async search(query: string): Promise<Family[]> {
    const normalizedQuery = normalizeName(query)
    return db.families
      .filter((f) => f.name.includes(normalizedQuery))
      .toArray()
  },

  // Get all families with their founders (for autocomplete display)
  async getAllWithFounders(): Promise<Array<{ family: Family; founder: Person | null }>> {
    const families = await db.families.orderBy('name').toArray()
    const results: Array<{ family: Family; founder: Person | null }> = []

    for (const family of families) {
      let founder: Person | null = null
      if (family.founderId) {
        founder = (await db.persons.get(family.founderId)) || null
      }
      results.push({ family, founder })
    }

    return results
  },

  // Get all families
  async getAll(): Promise<Family[]> {
    return db.families.orderBy('name').toArray()
  },

  // Get or create family by name (useful for migration/import)
  async getOrCreate(name: string, birthPlace?: string): Promise<Family> {
    const existing = await this.getByName(name)
    if (existing) return existing

    const id = await this.create({ name, birthPlace })
    return (await this.getById(id))!
  },

  // Update the founder of a family to a new ancestor
  async updateFounder(familyId: number, newFounderId: number): Promise<void> {
    const family = await this.getById(familyId)
    if (!family) {
      console.warn('[Family] Cannot update founder: family not found', familyId)
      return
    }

    if (family.founderId === newFounderId) {
      return // Already the founder
    }

    console.log('[Family] Updating founder:', {
      familyId,
      oldFounderId: family.founderId,
      newFounderId
    })

    await this.update(familyId, { founderId: newFounderId })
  },
}
