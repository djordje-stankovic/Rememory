// User entity - represents a registered user of the application
export interface User {
  id?: number
  email: string                    // Unique identifier for login
  passwordHash: string             // Hashed password (SHA-256 for frontend-only)
  personId?: number                // FK to Person - links user to tree
  displayName: string              // Shown in UI
  createdAt: string
  updatedAt: string
}

// Role types for family access
export type FamilyRole = 'owner' | 'contributor' | 'viewer'

// Role labels for display
export const roleLabels: Record<FamilyRole, string> = {
  owner: 'Owner',
  contributor: 'Contributor',
  viewer: 'Viewer',
}

// Role descriptions for display
export const roleDescriptions: Record<FamilyRole, string> = {
  owner: 'Full access - can edit, delete, and manage all family members',
  contributor: 'Can add and edit people, photos, and documents',
  viewer: 'Can view all family content but cannot make changes',
}

// FamilyAccess entity - grants a user access to a family
export interface FamilyAccess {
  id?: number
  userId: number                   // FK to User
  familyId: number                 // FK to Family
  role: FamilyRole
  grantedBy?: number               // userId who granted access
  createdAt: string
}

// InviteCode entity - shareable codes for joining families
export interface InviteCode {
  id?: number
  code: string                     // 8-char alphanumeric code
  familyId: number                 // FK to Family being invited to
  createdBy: number                // userId who created invite
  role: 'contributor' | 'viewer'   // Role granted on redemption (not owner)
  usedBy?: number                  // userId who redeemed (null if unused)
  expiresAt?: string               // Optional expiration (ISO date string)
  createdAt: string
}

// Helper to check if a role can edit content
export function canEditWithRole(role: FamilyRole): boolean {
  return role === 'owner' || role === 'contributor'
}

// Helper to check if a role can invite others
export function canInviteWithRole(role: FamilyRole): boolean {
  return role === 'owner' || role === 'contributor'
}

// Helper to check if a role can grant a specific role
export function canGrantRole(grantingRole: FamilyRole, targetRole: FamilyRole): boolean {
  if (grantingRole === 'owner') return true
  if (grantingRole === 'contributor') return targetRole !== 'owner'
  return false
}

// Generate a random 8-character alphanumeric code
export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // Avoid ambiguous chars (0/O, 1/I/L)
  let code = ''
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return code
}

// Hash a password using Web Crypto API (SHA-256)
// Note: This is NOT secure for production - client-side hashing is for demo only
export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(password)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

// Verify a password against a hash
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const passwordHash = await hashPassword(password)
  return passwordHash === hash
}
