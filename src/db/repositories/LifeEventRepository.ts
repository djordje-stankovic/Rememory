import { db } from '../index'
import type { LifeEvent } from '../../types'

export const lifeEventRepository = {
  // Get all life events for a person, sorted by yearStart
  async getByPersonId(personId: number): Promise<LifeEvent[]> {
    const events = await db.lifeEvents
      .where('personId')
      .equals(personId)
      .toArray()
    return events.sort((a, b) => a.yearStart - b.yearStart)
  },

  // Get all life events
  async getAll(): Promise<LifeEvent[]> {
    return db.lifeEvents.toArray()
  },

  // Get a single life event by ID
  async getById(id: number): Promise<LifeEvent | undefined> {
    return db.lifeEvents.get(id)
  },

  // Create a new life event
  async create(event: Omit<LifeEvent, 'id' | 'createdAt' | 'updatedAt'>): Promise<number> {
    const now = new Date().toISOString()
    return db.lifeEvents.add({
      ...event,
      createdAt: now,
      updatedAt: now,
    } as LifeEvent)
  },

  // Update a life event
  async update(id: number, changes: Partial<LifeEvent>): Promise<void> {
    await db.lifeEvents.update(id, {
      ...changes,
      updatedAt: new Date().toISOString(),
    })
  },

  // Delete a life event
  async delete(id: number): Promise<void> {
    await db.lifeEvents.delete(id)
  },

  // Delete all life events for a person
  async deleteByPersonId(personId: number): Promise<void> {
    await db.lifeEvents.where('personId').equals(personId).delete()
  },
}
