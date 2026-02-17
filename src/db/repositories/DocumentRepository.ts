import { liveQuery } from 'dexie'
import { db } from '../index'
import type { Document, DocumentType } from '../../types'

export const documentRepository = {
  // Get all documents as reactive query
  observeAll() {
    return liveQuery(() => db.documents.orderBy('createdAt').reverse().toArray())
  },

  // Get document by ID
  async getById(id: number): Promise<Document | undefined> {
    return db.documents.get(id)
  },

  // Get document with linked persons
  async getWithPersons(id: number) {
    const document = await db.documents.get(id)
    if (!document) return null

    const persons = document.personIds.length > 0
      ? await db.persons.where('id').anyOf(document.personIds).toArray()
      : []

    return { document, persons }
  },

  // Create a new document
  async create(doc: Omit<Document, 'id' | 'createdAt' | 'updatedAt'>): Promise<number> {
    const now = new Date().toISOString()
    return db.documents.add({
      ...doc,
      createdAt: now,
      updatedAt: now,
    } as Document)
  },

  // Update a document
  async update(id: number, updates: Partial<Document>): Promise<number> {
    return db.documents.update(id, {
      ...updates,
      updatedAt: new Date().toISOString(),
    })
  },

  // Delete a document
  async delete(id: number): Promise<void> {
    await db.documents.delete(id)
  },

  // Get all documents
  async getAll(): Promise<Document[]> {
    return db.documents.orderBy('createdAt').reverse().toArray()
  },

  // Get documents by person ID
  async getByPersonId(personId: number): Promise<Document[]> {
    return db.documents
      .filter(doc => doc.personIds.includes(personId))
      .toArray()
  },

  // Get documents by family name
  async getByFamilyName(familyName: string): Promise<Document[]> {
    return db.documents
      .where('familyName')
      .equals(familyName)
      .toArray()
  },

  // Get documents by type
  async getByType(type: DocumentType): Promise<Document[]> {
    return db.documents
      .where('type')
      .equals(type)
      .toArray()
  },

  // Search documents by title or content
  async search(query: string): Promise<Document[]> {
    const lowerQuery = query.toLowerCase()
    return db.documents
      .filter(doc =>
        doc.title.toLowerCase().includes(lowerQuery) ||
        (doc.content?.toLowerCase().includes(lowerQuery) ?? false)
      )
      .toArray()
  },

  // Get recent documents
  async getRecent(limit: number = 10): Promise<Document[]> {
    return db.documents.orderBy('createdAt').reverse().limit(limit).toArray()
  },
}
