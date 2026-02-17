import { liveQuery } from 'dexie'
import { db } from '../index'
import type { InviteCode } from '../../types/user'
import type { Family } from '../../types'
import { generateInviteCode } from '../../types/user'

export const inviteCodeRepository = {
  // Get all codes for a family as reactive query
  observeByFamilyId(familyId: number) {
    return liveQuery(() =>
      db.inviteCodes.where('familyId').equals(familyId).reverse().sortBy('createdAt')
    )
  },

  // Get all codes created by a user
  observeByCreator(userId: number) {
    return liveQuery(() =>
      db.inviteCodes.where('createdBy').equals(userId).reverse().sortBy('createdAt')
    )
  },

  // Get code by ID
  async getById(id: number): Promise<InviteCode | undefined> {
    return db.inviteCodes.get(id)
  },

  // Get code by code string
  async getByCode(code: string): Promise<InviteCode | undefined> {
    const upperCode = code.toUpperCase()
    return db.inviteCodes.where('code').equals(upperCode).first()
  },

  // Create a new invite code
  async create(data: {
    familyId: number
    createdBy: number
    role: 'contributor' | 'viewer'
    expiresAt?: string
  }): Promise<InviteCode> {
    // Generate unique code
    let code: string
    let attempts = 0
    const maxAttempts = 10

    do {
      code = generateInviteCode()
      const existing = await this.getByCode(code)
      if (!existing) break
      attempts++
    } while (attempts < maxAttempts)

    if (attempts >= maxAttempts) {
      throw new Error('Failed to generate unique invite code')
    }

    const now = new Date().toISOString()
    const inviteCode: InviteCode = {
      code,
      familyId: data.familyId,
      createdBy: data.createdBy,
      role: data.role,
      expiresAt: data.expiresAt,
      createdAt: now,
    }

    const id = await db.inviteCodes.add(inviteCode)
    return { ...inviteCode, id }
  },

  // Validate an invite code
  async validate(code: string): Promise<{
    valid: boolean
    invite?: InviteCode
    family?: Family
    error?: string
  }> {
    const invite = await this.getByCode(code)

    if (!invite) {
      return { valid: false, error: 'Invalid invite code' }
    }

    if (invite.usedBy) {
      return { valid: false, error: 'This invite code has already been used' }
    }

    if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
      return { valid: false, error: 'This invite code has expired' }
    }

    const family = await db.families.get(invite.familyId)
    if (!family) {
      return { valid: false, error: 'Family no longer exists' }
    }

    return { valid: true, invite, family }
  },

  // Redeem an invite code
  async redeem(code: string, userId: number): Promise<InviteCode | null> {
    const validation = await this.validate(code)
    if (!validation.valid || !validation.invite) {
      return null
    }

    const invite = validation.invite
    await db.inviteCodes.update(invite.id!, { usedBy: userId })

    return { ...invite, usedBy: userId }
  },

  // Get all codes for a family
  async getByFamilyId(familyId: number): Promise<InviteCode[]> {
    return db.inviteCodes.where('familyId').equals(familyId).toArray()
  },

  // Get all codes created by a user
  async getByCreator(userId: number): Promise<InviteCode[]> {
    return db.inviteCodes.where('createdBy').equals(userId).toArray()
  },

  // Get unused codes for a family
  async getUnusedByFamilyId(familyId: number): Promise<InviteCode[]> {
    const codes = await this.getByFamilyId(familyId)
    const now = new Date()
    return codes.filter((c) => {
      if (c.usedBy) return false
      if (c.expiresAt && new Date(c.expiresAt) < now) return false
      return true
    })
  },

  // Delete an invite code
  async delete(id: number): Promise<void> {
    await db.inviteCodes.delete(id)
  },

  // Delete all codes for a family
  async deleteByFamilyId(familyId: number): Promise<void> {
    await db.inviteCodes.where('familyId').equals(familyId).delete()
  },

  // Get all codes
  async getAll(): Promise<InviteCode[]> {
    return db.inviteCodes.toArray()
  },

  // Get code with family details
  async getWithFamily(
    code: string
  ): Promise<{ invite: InviteCode; family: Family } | null> {
    const invite = await this.getByCode(code)
    if (!invite) return null

    const family = await db.families.get(invite.familyId)
    if (!family) return null

    return { invite, family }
  },
}
