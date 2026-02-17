import { liveQuery } from 'dexie'
import { db } from '../index'
import type { Photo } from '../../types'

export const photoRepository = {
  // Get all photos as reactive query
  observeAll() {
    return liveQuery(() => db.photos.orderBy('dateUploaded').reverse().toArray())
  },

  // Get photo by ID
  async getById(id: number): Promise<Photo | undefined> {
    return db.photos.get(id)
  },

  // Get photo with all tags
  async getWithTags(id: number) {
    const photo = await db.photos.get(id)
    if (!photo) return null

    const tags = await db.tags.where('photoId').equals(id).toArray()
    const personIds = tags.map((t) => t.personId)
    const persons = await db.persons.where('id').anyOf(personIds).toArray()

    return { photo, tags, persons }
  },

  // Create a new photo
  async create(photo: Omit<Photo, 'id' | 'dateUploaded'>): Promise<number> {
    return db.photos.add({
      ...photo,
      dateUploaded: new Date().toISOString(),
    } as Photo)
  },

  // Update a photo
  async update(id: number, updates: Partial<Photo>): Promise<number> {
    return db.photos.update(id, updates)
  },

  // Delete a photo and its tags
  async delete(id: number): Promise<void> {
    await db.transaction('rw', [db.photos, db.tags], async () => {
      await db.tags.where('photoId').equals(id).delete()
      await db.photos.delete(id)
    })
  },

  // Get all photos
  async getAll(): Promise<Photo[]> {
    return db.photos.orderBy('dateUploaded').reverse().toArray()
  },

  // Get photos by person ID
  async getByPersonId(personId: number): Promise<Photo[]> {
    const tags = await db.tags.where('personId').equals(personId).toArray()
    const photoIds = tags.map((t) => t.photoId)
    return db.photos.where('id').anyOf(photoIds).toArray()
  },

  // Get recent photos
  async getRecent(limit: number = 10): Promise<Photo[]> {
    return db.photos.orderBy('dateUploaded').reverse().limit(limit).toArray()
  },
}
