import { computed } from 'vue'
import { useAuth } from './useAuth'
import type { FamilyRole } from '../types/user'
import { canEditWithRole, canInviteWithRole, canGrantRole } from '../types/user'

export function usePermissions() {
  const { familyAccesses, isLoggedIn, isGuest } = useAuth()

  // Get role for a specific family
  const getRoleForFamily = (familyId: number): FamilyRole | null => {
    const access = familyAccesses.value.find((a) => a.familyId === familyId)
    return access?.role || null
  }

  // Check if user has any access to a family
  const hasAccessToFamily = (familyId: number): boolean => {
    return familyAccesses.value.some((a) => a.familyId === familyId)
  }

  // Check if user can view a family
  // Guests have limited view (just family names and counts)
  // Logged-in users with access can view all content
  const canViewFamily = (familyId: number): boolean => {
    if (isGuest.value) return true // Guests have limited view
    return hasAccessToFamily(familyId)
  }

  // Check if user can edit content in a family
  const canEditFamily = (familyId: number): boolean => {
    if (!isLoggedIn.value) return false
    const role = getRoleForFamily(familyId)
    return role ? canEditWithRole(role) : false
  }

  // Check if user can invite others to a family
  const canInviteToFamily = (familyId: number): boolean => {
    if (!isLoggedIn.value) return false
    const role = getRoleForFamily(familyId)
    return role ? canInviteWithRole(role) : false
  }

  // Check if user can grant a specific role in a family
  const canGrantRoleInFamily = (familyId: number, targetRole: FamilyRole): boolean => {
    if (!isLoggedIn.value) return false
    const role = getRoleForFamily(familyId)
    return role ? canGrantRole(role, targetRole) : false
  }

  // Check if user is owner of a family
  const isOwnerOfFamily = (familyId: number): boolean => {
    return getRoleForFamily(familyId) === 'owner'
  }

  // Check if user can edit a specific person
  // User can edit if they have contributor/owner access to the person's family
  const canEditPerson = (personFamilyId: number | undefined): boolean => {
    if (!isLoggedIn.value) return false
    if (!personFamilyId) return false
    return canEditFamily(personFamilyId)
  }

  // Check if user can view a specific person
  const canViewPerson = (personFamilyId: number | undefined): boolean => {
    if (isGuest.value) return true // Limited view for guests
    if (!personFamilyId) return true // No family = public
    return hasAccessToFamily(personFamilyId)
  }

  // Get all families user can edit
  const editableFamilyIds = computed(() => {
    return familyAccesses.value
      .filter((a) => canEditWithRole(a.role))
      .map((a) => a.familyId)
  })

  // Get all families user can invite to
  const invitableFamilyIds = computed(() => {
    return familyAccesses.value
      .filter((a) => canInviteWithRole(a.role))
      .map((a) => a.familyId)
  })

  // Check if user has any edit permissions
  const hasAnyEditPermission = computed(() => {
    return editableFamilyIds.value.length > 0
  })

  // Check if user has any invite permissions
  const hasAnyInvitePermission = computed(() => {
    return invitableFamilyIds.value.length > 0
  })

  // Get highest role across all families
  const highestRole = computed((): FamilyRole | null => {
    if (familyAccesses.value.length === 0) return null
    const roleOrder: FamilyRole[] = ['viewer', 'contributor', 'owner']
    let highest: FamilyRole | null = null
    for (const access of familyAccesses.value) {
      if (!highest || roleOrder.indexOf(access.role) > roleOrder.indexOf(highest)) {
        highest = access.role
      }
    }
    return highest
  })

  return {
    // Methods
    getRoleForFamily,
    hasAccessToFamily,
    canViewFamily,
    canEditFamily,
    canInviteToFamily,
    canGrantRoleInFamily,
    isOwnerOfFamily,
    canEditPerson,
    canViewPerson,

    // Computed
    editableFamilyIds,
    invitableFamilyIds,
    hasAnyEditPermission,
    hasAnyInvitePermission,
    highestRole,
  }
}
