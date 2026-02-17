import { db } from '../index'
import type { Tag } from '../../types'

export const tagRepository = {
  // Get a single tag by ID
  async getById(id: number): Promise<Tag | undefined> {
    return db.tags.get(id)
  },

  // Get all tags for a photo
  async getByPhotoId(photoId: number): Promise<Tag[]> {
    return db.tags.where('photoId').equals(photoId).toArray()
  },

  // Get all tags for a person
  async getByPersonId(personId: number): Promise<Tag[]> {
    return db.tags.where('personId').equals(personId).toArray()
  },

  // Create a new tag
  async create(tag: Omit<Tag, 'id' | 'createdAt'>): Promise<number> {
    return db.tags.add({
      ...tag,
      createdAt: new Date().toISOString(),
    } as Tag)
  },

  // Update a tag
  async update(id: number, updates: Partial<Tag>): Promise<number> {
    return db.tags.update(id, updates)
  },

  // Delete a tag
  async delete(id: number): Promise<void> {
    await db.tags.delete(id)
  },

  // Delete all tags for a photo
  async deleteByPhotoId(photoId: number): Promise<number> {
    return db.tags.where('photoId').equals(photoId).delete()
  },

  // Check if a person is already tagged in a photo
  async exists(personId: number, photoId: number): Promise<boolean> {
    const count = await db.tags
      .where('[personId+photoId]')
      .equals([personId, photoId])
      .count()
    return count > 0
  },
}
