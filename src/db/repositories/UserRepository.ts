import { liveQuery } from 'dexie'
import { db } from '../index'
import type { User, FamilyAccess } from '../../types/user'
import type { Person } from '../../types'
import { hashPassword, verifyPassword } from '../../types/user'

export const userRepository = {
  // Get all users as reactive query
  observeAll() {
    return liveQuery(() => db.users.orderBy('createdAt').toArray())
  },

  // Get user by ID
  async getById(id: number): Promise<User | undefined> {
    return db.users.get(id)
  },

  // Get user by email (case-insensitive)
  async getByEmail(email: string): Promise<User | undefined> {
    const lowerEmail = email.toLowerCase()
    return db.users.where('email').equalsIgnoreCase(lowerEmail).first()
  },

  // Get user with linked person
  async getWithPerson(id: number): Promise<{ user: User; person: Person | null } | null> {
    const user = await db.users.get(id)
    if (!user) return null

    let person: Person | null = null
    if (user.personId) {
      person = (await db.persons.get(user.personId)) || null
    }

    return { user, person }
  },

  // Create a new user (with password hashing)
  async create(data: {
    email: string
    password: string
    displayName: string
    personId?: number
  }): Promise<number> {
    // Check for existing email
    const existing = await this.getByEmail(data.email)
    if (existing) {
      throw new Error('Email already registered')
    }

    const now = new Date().toISOString()
    const passwordHash = await hashPassword(data.password)

    return db.users.add({
      email: data.email.toLowerCase(),
      passwordHash,
      displayName: data.displayName,
      personId: data.personId,
      createdAt: now,
      updatedAt: now,
    } as User)
  },

  // Authenticate user by email and password
  async authenticate(email: string, password: string): Promise<User | null> {
    const user = await this.getByEmail(email)
    if (!user) return null

    const isValid = await verifyPassword(password, user.passwordHash)
    if (!isValid) return null

    return user
  },

  // Update user profile
  async update(id: number, updates: Partial<Pick<User, 'displayName' | 'personId'>>): Promise<number> {
    return db.users.update(id, {
      ...updates,
      updatedAt: new Date().toISOString(),
    })
  },

  // Update user password
  async updatePassword(id: number, newPassword: string): Promise<number> {
    const passwordHash = await hashPassword(newPassword)
    return db.users.update(id, {
      passwordHash,
      updatedAt: new Date().toISOString(),
    })
  },

  // Link user to a person
  async linkToPerson(userId: number, personId: number): Promise<void> {
    await db.users.update(userId, {
      personId,
      updatedAt: new Date().toISOString(),
    })
  },

  // Unlink user from person
  async unlinkFromPerson(userId: number): Promise<void> {
    await db.users.update(userId, {
      personId: undefined,
      updatedAt: new Date().toISOString(),
    })
  },

  // Delete a user (cascades to familyAccess)
  async delete(id: number): Promise<void> {
    await db.transaction('rw', [db.users, db.familyAccess, db.inviteCodes], async () => {
      // Remove user's family access entries
      await db.familyAccess.where('userId').equals(id).delete()
      // Mark invite codes created by this user as orphaned (keep for history)
      // Note: we don't delete them to preserve audit trail
      await db.users.delete(id)
    })
  },

  // Get all users
  async getAll(): Promise<User[]> {
    return db.users.orderBy('createdAt').toArray()
  },

  // Search users by email or display name
  async search(query: string): Promise<User[]> {
    const lowerQuery = query.toLowerCase()
    return db.users
      .filter(
        (u) =>
          u.email.toLowerCase().includes(lowerQuery) ||
          u.displayName.toLowerCase().includes(lowerQuery)
      )
      .toArray()
  },

  // Get user's family accesses
  async getFamilyAccesses(userId: number): Promise<FamilyAccess[]> {
    return db.familyAccess.where('userId').equals(userId).toArray()
  },

  // Check if email is available
  async isEmailAvailable(email: string): Promise<boolean> {
    const existing = await this.getByEmail(email)
    return !existing
  },
}
