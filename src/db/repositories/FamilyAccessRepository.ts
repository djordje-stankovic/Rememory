import { liveQuery } from 'dexie'
import { db } from '../index'
import type { FamilyAccess, FamilyRole } from '../../types/user'
import type { Family } from '../../types'

export const familyAccessRepository = {
  // Get all accesses for a user as reactive query
  observeByUserId(userId: number) {
    return liveQuery(() => db.familyAccess.where('userId').equals(userId).toArray())
  },

  // Get all accesses for a family as reactive query
  observeByFamilyId(familyId: number) {
    return liveQuery(() => db.familyAccess.where('familyId').equals(familyId).toArray())
  },

  // Get access by ID
  async getById(id: number): Promise<FamilyAccess | undefined> {
    return db.familyAccess.get(id)
  },

  // Get specific access (user + family combination)
  async getAccess(userId: number, familyId: number): Promise<FamilyAccess | undefined> {
    return db.familyAccess
      .where('[userId+familyId]')
      .equals([userId, familyId])
      .first()
  },

  // Get all accesses for a user
  async getByUserId(userId: number): Promise<FamilyAccess[]> {
    return db.familyAccess.where('userId').equals(userId).toArray()
  },

  // Get all accesses for a family
  async getByFamilyId(familyId: number): Promise<FamilyAccess[]> {
    return db.familyAccess.where('familyId').equals(familyId).toArray()
  },

  // Get all families a user has access to (with family details)
  async getUserFamilies(userId: number): Promise<Array<{ access: FamilyAccess; family: Family }>> {
    const accesses = await this.getByUserId(userId)
    const results: Array<{ access: FamilyAccess; family: Family }> = []

    for (const access of accesses) {
      const family = await db.families.get(access.familyId)
      if (family) {
        results.push({ access, family })
      }
    }

    return results
  },

  // Grant access to a family
  async grant(data: {
    userId: number
    familyId: number
    role: FamilyRole
    grantedBy?: number
  }): Promise<number> {
    // Check if access already exists
    const existing = await this.getAccess(data.userId, data.familyId)
    if (existing) {
      // Update existing access if new role is higher
      const roleOrder: FamilyRole[] = ['viewer', 'contributor', 'owner']
      const existingIndex = roleOrder.indexOf(existing.role)
      const newIndex = roleOrder.indexOf(data.role)
      if (newIndex > existingIndex) {
        await this.updateRole(existing.id!, data.role)
      }
      return existing.id!
    }

    const now = new Date().toISOString()
    return db.familyAccess.add({
      userId: data.userId,
      familyId: data.familyId,
      role: data.role,
      grantedBy: data.grantedBy,
      createdAt: now,
    } as FamilyAccess)
  },

  // Update access role
  async updateRole(id: number, role: FamilyRole): Promise<number> {
    return db.familyAccess.update(id, { role })
  },

  // Revoke access
  async revoke(id: number): Promise<void> {
    await db.familyAccess.delete(id)
  },

  // Revoke all access for a user to a family
  async revokeAccess(userId: number, familyId: number): Promise<void> {
    const access = await this.getAccess(userId, familyId)
    if (access?.id) {
      await this.revoke(access.id)
    }
  },

  // Check if user has any access to family
  async hasAccess(userId: number, familyId: number): Promise<boolean> {
    const access = await this.getAccess(userId, familyId)
    return !!access
  },

  // Check if user can edit in family
  async canEdit(userId: number, familyId: number): Promise<boolean> {
    const access = await this.getAccess(userId, familyId)
    return access?.role === 'owner' || access?.role === 'contributor'
  },

  // Check if user is owner of family
  async isOwner(userId: number, familyId: number): Promise<boolean> {
    const access = await this.getAccess(userId, familyId)
    return access?.role === 'owner'
  },

  // Get user's role in family
  async getRole(userId: number, familyId: number): Promise<FamilyRole | null> {
    const access = await this.getAccess(userId, familyId)
    return access?.role || null
  },

  // Grant automatic family access based on person relationships
  // This grants access to:
  // 1. Person's own family (from person.familyId)
  // 2. Mother's family
  // 3. Father's family
  async grantAutomaticAccess(userId: number, personId: number): Promise<void> {
    const person = await db.persons.get(personId)
    if (!person) return

    const familyIds = new Set<number>()

    // 1. Own family
    if (person.familyId) {
      familyIds.add(person.familyId)
    }

    // 2. Get parent relationships
    const parentRels = await db.relationships
      .where('[personId1+type]')
      .equals([personId, 'child'])
      .toArray()

    // Add relationships where person is personId2 with type 'parent'
    const parentRels2 = await db.relationships
      .where('[personId2+type]')
      .equals([personId, 'parent'])
      .toArray()

    // Combine parent IDs
    const parentIds = [
      ...parentRels.map((r) => r.personId2),
      ...parentRels2.map((r) => r.personId1),
    ]

    // 3. Get parents' families
    for (const parentId of parentIds) {
      const parent = await db.persons.get(parentId)
      if (parent?.familyId) {
        familyIds.add(parent.familyId)
      }
    }

    // Grant contributor access to all families
    for (const familyId of familyIds) {
      await this.grant({
        userId,
        familyId,
        role: 'contributor',
      })
    }
  },

  // Get all access entries
  async getAll(): Promise<FamilyAccess[]> {
    return db.familyAccess.toArray()
  },

  // Delete all access for a user
  async deleteByUserId(userId: number): Promise<void> {
    await db.familyAccess.where('userId').equals(userId).delete()
  },

  // Delete all access for a family
  async deleteByFamilyId(familyId: number): Promise<void> {
    await db.familyAccess.where('familyId').equals(familyId).delete()
  },
}
