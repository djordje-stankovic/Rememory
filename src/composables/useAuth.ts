import { ref, computed } from 'vue'
import type { User, FamilyAccess } from '../types/user'
import type { Person } from '../types'
import { userRepository } from '../db/repositories/UserRepository'
import { familyAccessRepository } from '../db/repositories/FamilyAccessRepository'
import { inviteCodeRepository } from '../db/repositories/InviteCodeRepository'
import { familyRepository } from '../db/repositories/FamilyRepository'
import { personRepository } from '../db/repositories/PersonRepository'

const AUTH_KEY = 'rememory-auth-user-id'

// Shared state across all components
const currentUser = ref<User | null>(null)
const currentPerson = ref<Person | null>(null)
const familyAccesses = ref<FamilyAccess[]>([])
const isLoading = ref(true)
const isInitialized = ref(false)

export function useAuth() {
  // Initialize auth state from localStorage
  const initialize = async () => {
    if (isInitialized.value) return

    isLoading.value = true
    try {
      const savedUserId = localStorage.getItem(AUTH_KEY)
      if (savedUserId) {
        const userId = parseInt(savedUserId, 10)
        if (!isNaN(userId)) {
          const result = await userRepository.getWithPerson(userId)
          if (result) {
            currentUser.value = result.user
            currentPerson.value = result.person
            // Load family accesses
            familyAccesses.value = await familyAccessRepository.getByUserId(userId)
          } else {
            // User no longer exists, clear storage
            localStorage.removeItem(AUTH_KEY)
          }
        }
      }
    } catch (error) {
      console.error('Failed to initialize auth:', error)
      localStorage.removeItem(AUTH_KEY)
    } finally {
      isLoading.value = false
      isInitialized.value = true
    }
  }

  // Login with email and password
  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const user = await userRepository.authenticate(email, password)
      if (!user) {
        return { success: false, error: 'Invalid email or password' }
      }

      // Set current user
      currentUser.value = user
      localStorage.setItem(AUTH_KEY, String(user.id))

      // Load linked person
      if (user.personId) {
        const result = await userRepository.getWithPerson(user.id!)
        currentPerson.value = result?.person || null
      }

      // Load family accesses
      familyAccesses.value = await familyAccessRepository.getByUserId(user.id!)

      return { success: true }
    } catch (error) {
      console.error('Login error:', error)
      return { success: false, error: 'An error occurred during login' }
    }
  }

  // Register a new user
  const register = async (data: {
    email: string
    password: string
    firstName: string
    lastName: string
    gender: 'male' | 'female'
    birthDate?: string
    birthPlace?: string
    personId?: number
    inviteCode?: string
  }): Promise<{ success: boolean; error?: string; userId?: number }> => {
    try {
      // Check if email is available
      const isAvailable = await userRepository.isEmailAvailable(data.email)
      if (!isAvailable) {
        return { success: false, error: 'Email already registered' }
      }

      // Validate invite code if provided
      let inviteValidation = null
      if (data.inviteCode) {
        inviteValidation = await inviteCodeRepository.validate(data.inviteCode)
        if (!inviteValidation.valid) {
          return { success: false, error: inviteValidation.error }
        }
      }

      // Derive displayName from first + last name
      const displayName = `${data.firstName} ${data.lastName}`

      let personId = data.personId
      let newFamilyId: number | undefined

      // Auto-create Family + Person if no existing person linked
      if (!personId) {
        // 1. Create NEW family (always unique per user - don't reuse existing families)
        newFamilyId = await familyRepository.create({
          name: data.lastName,
          birthPlace: data.birthPlace,
        })

        // 2. Create person
        personId = await personRepository.create({
          firstName: data.firstName,
          lastName: data.lastName,
          gender: data.gender,
          birthDate: data.birthDate,
          birthPlace: data.birthPlace,
          familyId: newFamilyId,
          bio: '',
          anecdotes: [],
        })

        // 3. Set as family founder
        await familyRepository.updateFounder(newFamilyId, personId)
      }

      // Create user
      const userId = await userRepository.create({
        email: data.email,
        password: data.password,
        displayName,
        personId,
      })

      // Set family owner now that we have the userId
      if (newFamilyId) {
        await familyRepository.update(newFamilyId, { ownerId: userId })
      }

      // Grant family access
      if (data.personId) {
        // Linked to existing person — grant automatic access (contributor to own + parents' families)
        await familyAccessRepository.grantAutomaticAccess(userId, data.personId)
      } else {
        // Auto-created person — grant owner access to the new family
        const person = await personRepository.getById(personId!)
        if (person?.familyId) {
          await familyAccessRepository.grant({
            userId,
            familyId: person.familyId,
            role: 'owner',
          })
        }
      }

      // Redeem invite code if provided
      if (data.inviteCode && inviteValidation?.invite) {
        await inviteCodeRepository.redeem(data.inviteCode, userId)
        await familyAccessRepository.grant({
          userId,
          familyId: inviteValidation.invite.familyId,
          role: inviteValidation.invite.role,
          grantedBy: inviteValidation.invite.createdBy,
        })
      }

      // Auto-login after registration
      const user = await userRepository.getById(userId)
      if (user) {
        currentUser.value = user
        localStorage.setItem(AUTH_KEY, String(userId))

        if (user.personId) {
          const result = await userRepository.getWithPerson(userId)
          currentPerson.value = result?.person || null
        }

        familyAccesses.value = await familyAccessRepository.getByUserId(userId)
      }

      return { success: true, userId }
    } catch (error) {
      console.error('Registration error:', error)
      return { success: false, error: 'An error occurred during registration' }
    }
  }

  // Logout
  const logout = () => {
    currentUser.value = null
    currentPerson.value = null
    familyAccesses.value = []
    localStorage.removeItem(AUTH_KEY)
  }

  // Update current user profile
  const updateProfile = async (updates: { displayName?: string }): Promise<boolean> => {
    if (!currentUser.value?.id) return false

    try {
      await userRepository.update(currentUser.value.id, updates)
      currentUser.value = await userRepository.getById(currentUser.value.id) || null
      return true
    } catch (error) {
      console.error('Failed to update profile:', error)
      return false
    }
  }

  // Link current user to a person
  const linkToPerson = async (personId: number): Promise<boolean> => {
    if (!currentUser.value?.id) return false

    try {
      await userRepository.linkToPerson(currentUser.value.id, personId)

      // Grant automatic family access
      await familyAccessRepository.grantAutomaticAccess(currentUser.value.id, personId)

      // Refresh user data
      const result = await userRepository.getWithPerson(currentUser.value.id)
      if (result) {
        currentUser.value = result.user
        currentPerson.value = result.person
        familyAccesses.value = await familyAccessRepository.getByUserId(currentUser.value.id!)
      }

      return true
    } catch (error) {
      console.error('Failed to link to person:', error)
      return false
    }
  }

  // Unlink current user from person
  const unlinkFromPerson = async (): Promise<boolean> => {
    if (!currentUser.value?.id) return false

    try {
      await userRepository.unlinkFromPerson(currentUser.value.id)
      currentUser.value = await userRepository.getById(currentUser.value.id) || null
      currentPerson.value = null
      return true
    } catch (error) {
      console.error('Failed to unlink from person:', error)
      return false
    }
  }

  // Redeem an invite code
  const redeemInviteCode = async (code: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser.value?.id) {
      return { success: false, error: 'You must be logged in to redeem an invite code' }
    }

    try {
      const validation = await inviteCodeRepository.validate(code)
      if (!validation.valid || !validation.invite) {
        return { success: false, error: validation.error }
      }

      // Redeem the code
      await inviteCodeRepository.redeem(code, currentUser.value.id)

      // Grant access
      await familyAccessRepository.grant({
        userId: currentUser.value.id,
        familyId: validation.invite.familyId,
        role: validation.invite.role,
        grantedBy: validation.invite.createdBy,
      })

      // Refresh family accesses
      familyAccesses.value = await familyAccessRepository.getByUserId(currentUser.value.id)

      return { success: true }
    } catch (error) {
      console.error('Failed to redeem invite code:', error)
      return { success: false, error: 'An error occurred while redeeming the invite code' }
    }
  }

  // Refresh family accesses
  const refreshFamilyAccesses = async () => {
    if (!currentUser.value?.id) return
    familyAccesses.value = await familyAccessRepository.getByUserId(currentUser.value.id)
  }

  // Computed properties
  const isLoggedIn = computed(() => !!currentUser.value)
  const isGuest = computed(() => !currentUser.value)
  const hasLinkedPerson = computed(() => !!currentUser.value?.personId)

  // Get family IDs user has access to
  const accessibleFamilyIds = computed(() => {
    return familyAccesses.value.map((a) => a.familyId)
  })

  // Check if user can edit a specific family (owner or contributor role)
  const canEditFamily = (familyId: number | null | undefined): boolean => {
    if (!familyId) return false
    if (!currentUser.value) return false
    const access = familyAccesses.value.find(a => a.familyId === familyId)
    return access?.role === 'owner' || access?.role === 'contributor'
  }

  // Get user's primary family (the one they own or their person belongs to)
  const primaryFamilyId = computed((): number | null => {
    // First priority: family they own
    const ownedFamily = familyAccesses.value.find(a => a.role === 'owner')
    if (ownedFamily) return ownedFamily.familyId

    // Second priority: family of their linked person
    if (currentPerson.value?.familyId) return currentPerson.value.familyId

    // Third priority: any family they have access to
    if (familyAccesses.value.length > 0) return familyAccesses.value[0].familyId

    return null
  })

  return {
    // State
    currentUser,
    currentPerson,
    familyAccesses,
    isLoading,
    isInitialized,

    // Computed
    isLoggedIn,
    isGuest,
    hasLinkedPerson,
    accessibleFamilyIds,
    primaryFamilyId,

    // Methods
    canEditFamily,
    initialize,
    login,
    register,
    logout,
    updateProfile,
    linkToPerson,
    unlinkFromPerson,
    redeemInviteCode,
    refreshFamilyAccesses,
  }
}
