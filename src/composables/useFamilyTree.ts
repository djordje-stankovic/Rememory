import { ref, computed, watch } from 'vue'
import type { Person, Relationship, Family } from '../types'
import { formatFamilyName, normalizeName } from '../types'
import type { FamilyTreeData, PersonNode, MarriageNode } from '../types/familyTree'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { tagRepository } from '../db/repositories/TagRepository'
import { familyRepository } from '../db/repositories/FamilyRepository'
import { useAuth } from './useAuth'

// Global state (singleton)
const currentFamilyName = ref<string | null>(null)
const currentFamilyId = ref<number | null>(null)
const rootPersonId = ref<number | null>(null)  // NEW: The person from which tree is built
const allFamiliesData = ref<Family[]>([])
const allPersons = ref<Person[]>([])
const allRelationships = ref<Relationship[]>([])
const treeData = ref<FamilyTreeData | null>(null)
const isLoading = ref(false)
const expandedBoundaries = ref<Set<number>>(new Set())
const focusPersonId = ref<number | null>(null)
const profilePictures = ref<Map<number, string>>(new Map())  // personId -> blob URL
let watchersInitialized = false

export function useFamilyTree() {
  const { isLoggedIn, familyAccesses } = useAuth()

  // Get all family names from Family entities (formatted for display)
  const allFamilies = computed(() => {
    return allFamiliesData.value.map(f => formatFamilyName(f.name)).sort()
  })

  // Get families the user has access to (for permission-aware components)
  const accessibleFamilies = computed(() => {
    // Guests see all families (with limited detail in the UI)
    if (!isLoggedIn.value) {
      return allFamiliesData.value
    }
    // Logged-in users see families they have access to
    const accessibleIds = new Set(familyAccesses.value.map(a => a.familyId))
    return allFamiliesData.value.filter(f => f.id && accessibleIds.has(f.id))
  })

  // Get all persons in the current tree (connected through relationships)
  // This includes people from different families who married in
  const treePersons = computed(() => {
    if (!treeData.value) {
      return [] // No tree = no persons
    }
    // Extract all persons from the tree nodes
    const persons: Person[] = []
    for (const node of treeData.value.personNodes.values()) {
      persons.push(node.person)
    }
    return persons
  })

  // Legacy: Get persons by familyId only (kept for backwards compatibility)
  const familyPersons = computed(() => {
    if (!currentFamilyId.value) {
      return []
    }
    return allPersons.value.filter(p => p.familyId === currentFamilyId.value)
  })

  // Check if user has access to a specific family
  function hasAccessToFamily(familyId: number): boolean {
    if (!isLoggedIn.value) return true // Guests have limited access
    return familyAccesses.value.some(a => a.familyId === familyId)
  }

  // Helper to get family name by ID (formatted for display)
  function getFamilyNameById(familyId: number | undefined): string | undefined {
    if (!familyId) return undefined
    const family = allFamiliesData.value.find(f => f.id === familyId)
    return family ? formatFamilyName(family.name) : undefined
  }

  // Helper to get family ID by name (accepts any case)
  function getFamilyIdByName(familyName: string): number | undefined {
    const normalized = normalizeName(familyName)
    return allFamiliesData.value.find(f => normalizeName(f.name) === normalized)?.id
  }

  // Load profile pictures for all persons
  async function loadProfilePictures() {
    // Revoke old URLs first to prevent memory leaks
    for (const url of profilePictures.value.values()) {
      URL.revokeObjectURL(url)
    }
    profilePictures.value = new Map()

    for (const person of allPersons.value) {
      if (person.id && person.profilePictureTagId) {
        const tag = await tagRepository.getById(person.profilePictureTagId)
        if (tag?.croppedFaceBlob) {
          const url = URL.createObjectURL(tag.croppedFaceBlob)
          profilePictures.value.set(person.id, url)
        }
      }
    }
  }

  // Load all data from database
  async function loadData() {
    isLoading.value = true
    try {
      const result = await relationshipRepository.getAllWithPersons()
      allPersons.value = result.persons
      allRelationships.value = result.relationships

      // Load all families from database
      allFamiliesData.value = await familyRepository.getAll()

      // Load profile pictures for all persons
      await loadProfilePictures()

      // Don't auto-select family - let user choose via search or family selector
    } finally {
      isLoading.value = false
    }
  }

  // Get relationship type from person's perspective
  function getRelationType(rel: Relationship, personId: number): string {
    if (rel.personId1 === personId) {
      return rel.type
    }
    // Return inverse
    const inverses: Record<string, string> = {
      parent: 'child',
      child: 'parent',
      spouse: 'spouse',
      godfather: 'godchild',
      godchild: 'godfather',
      friend: 'friend'
    }
    return inverses[rel.type] || rel.type
  }

  // Get the other person in a relationship
  function getOtherPersonId(rel: Relationship, personId: number): number {
    return rel.personId1 === personId ? rel.personId2 : rel.personId1
  }

  // Check if person has parents (type === 'child' from person's perspective means "I am a child")
  function hasParents(personId: number): boolean {
    return allRelationships.value.some(rel => {
      const type = getRelationType(rel, personId)
      return type === 'child' && (rel.personId1 === personId || rel.personId2 === personId)
    })
  }

  // Get spouse(s) of a person
  function getSpouses(personId: number): Person[] {
    const spouseIds = allRelationships.value
      .filter(rel => rel.type === 'spouse' && (rel.personId1 === personId || rel.personId2 === personId))
      .map(rel => getOtherPersonId(rel, personId))

    return allPersons.value.filter(p => p.id && spouseIds.includes(p.id))
  }

  // Get spouses ordered by oldest child's birth date (for multiple marriages)
  function getSpousesOrdered(personId: number): Person[] {
    const spouses = getSpouses(personId)
    if (spouses.length <= 1) return spouses

    // Sort by oldest child's birth date
    return spouses.sort((a, b) => {
      const childrenA = getChildren(personId, a.id)
      const childrenB = getChildren(personId, b.id)
      const oldestA = childrenA.reduce<string | undefined>((oldest, child) =>
        child.birthDate && (!oldest || child.birthDate < oldest) ? child.birthDate : oldest, undefined)
      const oldestB = childrenB.reduce<string | undefined>((oldest, child) =>
        child.birthDate && (!oldest || child.birthDate < oldest) ? child.birthDate : oldest, undefined)
      if (!oldestA && !oldestB) return 0
      if (!oldestA) return 1
      if (!oldestB) return -1
      return oldestA.localeCompare(oldestB)
    })
  }

  // Get children of a person (or couple)
  // type === 'parent' from person's perspective means "I am a parent" (i.e., I have children)
  // If spouseId is provided, filters to SHARED children only (both parents)
  function getChildren(personId: number, spouseId?: number): Person[] {
    const childRelations = allRelationships.value.filter(rel => {
      const type = getRelationType(rel, personId)
      return type === 'parent' && (rel.personId1 === personId || rel.personId2 === personId)
    })

    const childIds = childRelations.map(rel => getOtherPersonId(rel, personId))

    let children: Person[]

    // If spouse provided, filter to shared children
    if (spouseId !== undefined) {
      const spouseChildRelations = allRelationships.value.filter(rel => {
        const type = getRelationType(rel, spouseId)
        return type === 'parent' && (rel.personId1 === spouseId || rel.personId2 === spouseId)
      })
      const spouseChildIds = new Set(spouseChildRelations.map(rel => getOtherPersonId(rel, spouseId)))
      children = allPersons.value.filter(p => p.id && childIds.includes(p.id) && spouseChildIds.has(p.id))
    } else {
      children = allPersons.value.filter(p => p.id && childIds.includes(p.id))
    }

    // Sort children by treeOrder for consistent positioning
    return children.sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))
  }

  // Get ALL children of a person (regardless of other parent)
  function getAllChildren(personId: number): Person[] {
    const childRelations = allRelationships.value.filter(rel => {
      const type = getRelationType(rel, personId)
      return type === 'parent' && (rel.personId1 === personId || rel.personId2 === personId)
    })

    const childIds = childRelations.map(rel => getOtherPersonId(rel, personId))
    const children = allPersons.value.filter(p => p.id && childIds.includes(p.id))

    // Sort children by treeOrder for consistent positioning
    return children.sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))
  }

  // Get children that belong ONLY to this person (not shared with any spouse)
  function getSingleParentChildren(personId: number, spouseIds: number[]): Person[] {
    const allMyChildren = getAllChildren(personId)

    // Get all children shared with any spouse
    const sharedChildIds = new Set<number>()
    for (const spouseId of spouseIds) {
      const sharedWithSpouse = getChildren(personId, spouseId)
      for (const child of sharedWithSpouse) {
        if (child.id) sharedChildIds.add(child.id)
      }
    }

    // Return children NOT shared with any spouse
    return allMyChildren.filter(c => c.id && !sharedChildIds.has(c.id))
  }

  // Find root couple for a family
  function findRootCouple(familyName: string): { spouse1: Person; spouse2: Person } | { person: Person } | null {
    // Get family ID from name
    const familyId = getFamilyIdByName(familyName)
    const normalizedFamilyName = normalizeName(familyName)

    // Find people belonging to this family (by familyId, with fallback to birthName for legacy data)
    const familyMembers = allPersons.value.filter(p => {
      if (familyId && p.familyId === familyId) return true
      // Fallback for legacy data without familyId
      if (!p.familyId && p.birthName && normalizeName(p.birthName) === normalizedFamilyName) return true
      return false
    })

    // Find those without parents (roots)
    const roots = familyMembers.filter(p => p.id && !hasParents(p.id))

    if (roots.length === 0) {
      // Fallback: just use first family member
      if (familyMembers.length > 0) {
        const person = familyMembers[0]
        const spouses = person.id ? getSpouses(person.id) : []
        if (spouses.length > 0) {
          return { spouse1: person, spouse2: spouses[0] }
        }
        return { person }
      }
      return null
    }

    // Find a root with a spouse
    for (const root of roots) {
      if (!root.id) continue
      const spouses = getSpouses(root.id)
      if (spouses.length > 0) {
        return { spouse1: root, spouse2: spouses[0] }
      }
    }

    // No married roots, return single person
    return { person: roots[0] }
  }

  // Build the family tree data structure
  function buildTree(familyName: string): FamilyTreeData {
    const tree: FamilyTreeData = {
      familyName,
      rootCouple: null,
      rootPerson: null,
      personNodes: new Map(),
      marriageNodes: new Map(),
      generations: new Map(),
      maxGeneration: 0,
      minGeneration: 0
    }

    const root = findRootCouple(familyName)
    if (!root) return tree

    // Helper to create marriage key
    const marriageKey = (id1: number, id2: number) => `m_${Math.min(id1, id2)}_${Math.max(id1, id2)}`

    // Get current family ID for comparison
    const currentFamilyIdLocal = getFamilyIdByName(familyName)
    const normalizedFamilyName = normalizeName(familyName)

    // Helper to check if person belongs to current family
    const belongsToFamily = (person: Person): boolean => {
      if (currentFamilyIdLocal && person.familyId === currentFamilyIdLocal) return true
      // Fallback for legacy data
      if (!person.familyId && person.birthName && normalizeName(person.birthName) === normalizedFamilyName) return true
      return false
    }

    // Helper to add person node
    const addPersonNode = (person: Person, generation: number, marriageId?: string): PersonNode => {
      const node: PersonNode = {
        type: 'person',
        id: `p_${person.id}`,
        generation,
        x: 0,
        y: 0,
        person,
        isMarriedIn: !belongsToFamily(person),
        marriageIds: marriageId ? [marriageId] : [],
        primaryMarriageId: marriageId,
        // Cross-family expansion fields (set later for children)
        isBoundaryNode: false,
        boundaryFamilyName: undefined,
        isExpanded: false
      }
      tree.personNodes.set(person.id!, node)

      // Add to generation list
      if (!tree.generations.has(generation)) {
        tree.generations.set(generation, [])
      }
      tree.generations.get(generation)!.push(node)

      tree.maxGeneration = Math.max(tree.maxGeneration, generation)
      tree.minGeneration = Math.min(tree.minGeneration, generation)

      return node
    }

    // BFS to build tree
    interface QueueItem {
      personId: number
      spouseId?: number
      generation: number
    }

    const visited = new Set<number>()
    const queue: QueueItem[] = []

    if ('spouse1' in root && 'spouse2' in root) {
      tree.rootCouple = root
      const mKey = marriageKey(root.spouse1.id!, root.spouse2.id!)

      // Add root couple nodes
      addPersonNode(root.spouse1, 0, mKey)
      addPersonNode(root.spouse2, 0, mKey)
      visited.add(root.spouse1.id!)
      visited.add(root.spouse2.id!)

      // Create marriage node
      const marriageNode: MarriageNode = {
        type: 'marriage',
        id: mKey,
        generation: 0,
        x: 0,
        y: 0,
        spouse1Id: root.spouse1.id!,
        spouse2Id: root.spouse2.id!,
        childrenIds: [],
        marriageOrder: 1
      }
      tree.marriageNodes.set(mKey, marriageNode)

      queue.push({ personId: root.spouse1.id!, spouseId: root.spouse2.id!, generation: 0 })
    } else if ('person' in root) {
      tree.rootPerson = root.person

      // Check if single root has children - if so, create single-parent marriage node
      const rootChildren = getAllChildren(root.person.id!)
      if (rootChildren.length > 0) {
        const singleParentKey = `sp_${root.person.id}`
        addPersonNode(root.person, 0, singleParentKey)

        // Create single-parent marriage node
        const singleParentNode: MarriageNode = {
          type: 'marriage',
          id: singleParentKey,
          generation: 0,
          x: 0,
          y: 0,
          spouse1Id: root.person.id!,
          spouse2Id: null,  // Single parent - no spouse
          childrenIds: [],
          marriageOrder: 1
        }
        tree.marriageNodes.set(singleParentKey, singleParentNode)
      } else {
        addPersonNode(root.person, 0)
      }
      visited.add(root.person.id!)
      queue.push({ personId: root.person.id!, generation: 0 })
    }

    // Helper to create single-parent marriage key
    const singleParentKey = (id: number) => `sp_${id}`

    // Process queue
    while (queue.length > 0) {
      const { personId, spouseId, generation } = queue.shift()!

      // Get children based on context
      let children: Person[]
      if (spouseId !== undefined) {
        // Get shared children for this marriage
        children = getChildren(personId, spouseId)
      } else {
        // Check if this person has spouses
        const personSpouses = getSpouses(personId)
        if (personSpouses.length > 0) {
          // Person has spouses - get only single-parent children (not shared with any spouse)
          const spouseIds = personSpouses.map(s => s.id!).filter(id => id !== undefined)
          children = getSingleParentChildren(personId, spouseIds)
        } else {
          // Person has no spouses - get all children
          children = getAllChildren(personId)
        }
      }

      // Sort children by birth date
      children.sort((a, b) => {
        if (!a.birthDate && !b.birthDate) return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)
        if (!a.birthDate) return 1
        if (!b.birthDate) return -1
        return a.birthDate.localeCompare(b.birthDate)
      })

      // Update marriage node with children (works for both married couples and single parents)
      if (spouseId !== undefined) {
        const mKey = marriageKey(personId, spouseId)
        const marriage = tree.marriageNodes.get(mKey)
        if (marriage) {
          marriage.childrenIds = children.map(c => c.id!)
        }
      } else if (children.length > 0) {
        // Single parent with children - update the single-parent marriage node
        const spKey = singleParentKey(personId)
        const singleParentMarriage = tree.marriageNodes.get(spKey)
        if (singleParentMarriage) {
          singleParentMarriage.childrenIds = children.map(c => c.id!)
        }
      }

      // Process each child
      for (const child of children) {
        if (!child.id || visited.has(child.id)) continue
        visited.add(child.id)

        const childGen = generation + 1

        // Check if child has spouse
        const childSpouses = getSpouses(child.id)

        // Cross-family boundary detection - child belongs to a different family
        const isCrossFamilyChild = !belongsToFamily(child)
        // Get the child's family name for display
        const childFamilyName = child.familyId
          ? getFamilyNameById(child.familyId)
          : child.birthName?.toUpperCase()

        if (childSpouses.length > 0) {
          // Child is married - handle up to 3 spouses
          // child.id is guaranteed to exist at this point (checked above)
          const childId = child.id!
          const orderedSpouses = getSpousesOrdered(childId).slice(0, 3)
          const primarySpouse = orderedSpouses[0]
          if (!primarySpouse.id) continue  // Skip if spouse has no ID
          const primaryMKey = marriageKey(childId, primarySpouse.id)

          // Check if child has any descendants (for boundary detection)
          // Include both shared children with spouses AND single-parent children
          const allChildDescendants = getAllChildren(childId)
          const hasAnyDescendants = allChildDescendants.length > 0

          // Determine if this is a boundary node
          const isBoundaryNode = isCrossFamilyChild && hasAnyDescendants
          const isExpanded = expandedBoundaries.value.has(childId)

          // Create child node (with primary marriage reference)
          const childNode = addPersonNode(child, childGen, primaryMKey)
          childNode.isBoundaryNode = isBoundaryNode
          childNode.boundaryFamilyName = childFamilyName
          childNode.isExpanded = isExpanded

          // Process each spouse (up to 3)
          orderedSpouses.forEach((spouse, spouseIndex) => {
            if (!spouse.id) return  // Skip spouses without ID
            const spouseId = spouse.id
            const mKey = marriageKey(childId, spouseId)
            const marriageOrder = spouseIndex + 1

            // Add marriage ID to child's marriageIds list
            if (!childNode.marriageIds.includes(mKey)) {
              childNode.marriageIds.push(mKey)
            }

            // Add spouse node if not visited
            if (!visited.has(spouseId)) {
              visited.add(spouseId)
              const spouseNode = addPersonNode(spouse, childGen, mKey)
              // Spouse node also references this marriage
              if (!spouseNode.marriageIds.includes(mKey)) {
                spouseNode.marriageIds.push(mKey)
              }
            } else {
              // Spouse already exists, add this marriage to their marriageIds
              const existingSpouseNode = tree.personNodes.get(spouseId)
              if (existingSpouseNode && !existingSpouseNode.marriageIds.includes(mKey)) {
                existingSpouseNode.marriageIds.push(mKey)
              }
            }

            // Calculate oldest child birth date for this marriage
            const marriageChildren = getChildren(childId, spouseId)
            const oldestChildBirthDate = marriageChildren.reduce<string | undefined>(
              (oldest, c) => c.birthDate && (!oldest || c.birthDate < oldest) ? c.birthDate : oldest,
              undefined
            )

            // Create marriage node
            const marriageNode: MarriageNode = {
              type: 'marriage',
              id: mKey,
              generation: childGen,
              x: 0,
              y: 0,
              spouse1Id: childId,
              spouse2Id: spouseId,
              childrenIds: [],
              marriageOrder,
              oldestChildBirthDate
            }
            tree.marriageNodes.set(mKey, marriageNode)

            // Only continue traversal if NOT a boundary OR if expanded
            if (!isBoundaryNode || isExpanded) {
              queue.push({ personId: childId, spouseId: spouseId, generation: childGen })
            }
          })

          // Also check for single-parent children (not shared with any spouse)
          const spouseIds = orderedSpouses.map(s => s.id!).filter(id => id !== undefined)
          const singleParentChildrenOfMarried = getSingleParentChildren(childId, spouseIds)
          if (singleParentChildrenOfMarried.length > 0 && (!isBoundaryNode || isExpanded)) {
            // Create single-parent marriage node for these children
            const spKey = singleParentKey(childId)
            if (!tree.marriageNodes.has(spKey)) {
              const singleParentMarriageNode: MarriageNode = {
                type: 'marriage',
                id: spKey,
                generation: childGen,
                x: 0,
                y: 0,
                spouse1Id: childId,
                spouse2Id: null,
                childrenIds: [],
                marriageOrder: orderedSpouses.length + 1  // After all marriages
              }
              tree.marriageNodes.set(spKey, singleParentMarriageNode)
              childNode.marriageIds.push(spKey)
            }
            // Queue for processing single-parent children
            queue.push({ personId: childId, generation: childGen })
          }
        } else {
          // Child is not married - check if they have children (single parent case)
          const childDescendants = getAllChildren(child.id)
          const hasDescendants = childDescendants.length > 0

          // Cross-family boundary detection for unmarried children
          const isBoundaryNode = isCrossFamilyChild && hasDescendants
          const isExpanded = expandedBoundaries.value.has(child.id!)

          if (hasDescendants) {
            // Single parent with children - create single-parent marriage node
            const spKey = singleParentKey(child.id)
            const childNode = addPersonNode(child, childGen, spKey)
            childNode.isBoundaryNode = isBoundaryNode
            childNode.boundaryFamilyName = childFamilyName
            childNode.isExpanded = isExpanded

            // Create single-parent marriage node
            const singleParentMarriageNode: MarriageNode = {
              type: 'marriage',
              id: spKey,
              generation: childGen,
              x: 0,
              y: 0,
              spouse1Id: child.id,
              spouse2Id: null,  // Single parent - no spouse
              childrenIds: [],
              marriageOrder: 1
            }
            tree.marriageNodes.set(spKey, singleParentMarriageNode)

            // Continue traversal for single parent (if not boundary or expanded)
            if (!isBoundaryNode || isExpanded) {
              queue.push({ personId: child.id, generation: childGen })
            }
          } else {
            // No spouse and no children - just a leaf node
            const childNode = addPersonNode(child, childGen)
            childNode.boundaryFamilyName = childFamilyName
          }
        }
      }
    }

    return tree
  }

  /**
   * NEW: Build tree from stored layout positions (treeGeneration/treeOrder)
   * This displays all family members at their stored positions without
   * complex root-finding or traversal algorithms - like the builder does.
   */
  function buildTreeByStoredLayout(familyId: number): FamilyTreeData {
    const familyMembers = allPersons.value.filter(p => p.familyId === familyId)
    const tree: FamilyTreeData = {
      familyName: getFamilyNameById(familyId) || 'Tree',
      rootCouple: null,
      rootPerson: null,
      personNodes: new Map(),
      marriageNodes: new Map(),
      generations: new Map(),
      maxGeneration: 0,
      minGeneration: 0
    }

    if (familyMembers.length === 0) return tree

    // Debug: log what treeGeneration values we're working with
    console.log(`[buildTree] Family ${familyId}: ${familyMembers.length} members, generations:`,
      familyMembers.map(p => `${p.firstName} ${p.lastName}: gen=${p.treeGeneration}`).join(', '))

    // If no members have stored layout positions, compute generations via BFS
    // within family scope (don't fall back to buildTreeFromPerson which has no family filtering)
    const hasStoredLayout = familyMembers.some(p => p.treeGeneration != null)
    if (!hasStoredLayout) {
      const family = allFamiliesData.value.find(f => f.id === familyId)
      const founderId = family?.founderId ?? familyMembers[0]?.id
      if (founderId) {
        // Compute generations for family members using BFS within family scope
        const familyIdSet = new Set(familyMembers.map(p => p.id).filter((id): id is number => id != null))
        const generationMap = new Map<number, number>()
        const bfsQueue: { id: number; gen: number }[] = [{ id: founderId, gen: 0 }]
        const bfsVisited = new Set<number>([founderId])
        generationMap.set(founderId, 0)

        while (bfsQueue.length > 0) {
          const { id: currentId, gen } = bfsQueue.shift()!

          // Find children of this person that are in this family
          const children = getAllChildren(currentId)
          for (const child of children) {
            if (child.id && familyIdSet.has(child.id) && !bfsVisited.has(child.id)) {
              bfsVisited.add(child.id)
              generationMap.set(child.id, gen + 1)
              bfsQueue.push({ id: child.id, gen: gen + 1 })
            }
          }

          // Also check if this person is a child of someone in the family (walk up)
          const parentRelations = allRelationships.value.filter(rel => {
            const type = getRelationType(rel, currentId)
            return type === 'child' && (rel.personId1 === currentId || rel.personId2 === currentId)
          })
          for (const rel of parentRelations) {
            const parentId = getOtherPersonId(rel, currentId)
            if (familyIdSet.has(parentId) && !bfsVisited.has(parentId)) {
              bfsVisited.add(parentId)
              generationMap.set(parentId, gen - 1)
              bfsQueue.push({ id: parentId, gen: gen - 1 })
            }
          }
        }

        // Assign any unvisited family members to generation 0
        for (const member of familyMembers) {
          if (member.id && !generationMap.has(member.id)) {
            generationMap.set(member.id, 0)
          }
        }

        // Normalize generations so minimum is 0
        const minGen = Math.min(...generationMap.values())
        for (const [pid, gen] of generationMap) {
          generationMap.set(pid, gen - minGen)
        }

        // Apply computed generations to family members for this build
        for (const member of familyMembers) {
          if (member.id) {
            ;(member as any)._computedGeneration = generationMap.get(member.id) ?? 0
          }
        }
      }
    }

    const marriageKey = (id1: number, id2: number) => `m_${Math.min(id1, id2)}_${Math.max(id1, id2)}`
    const singleParentKey = (id: number) => `sp_${id}`

    // Track which marriages we've created
    const createdMarriages = new Set<string>()

    // First pass: create all person nodes with their stored positions
    for (const person of familyMembers) {
      if (!person.id) continue

      const generation = person.treeGeneration ?? (person as any)._computedGeneration ?? 0

      const node: PersonNode = {
        type: 'person',
        id: `p_${person.id}`,
        generation,
        x: 0,
        y: 0,
        person,
        isMarriedIn: false,  // Will be updated when processing spouses
        marriageIds: [],
        primaryMarriageId: undefined,
        isBoundaryNode: false,
        boundaryFamilyName: undefined,
        isExpanded: false
      }

      tree.personNodes.set(person.id, node)

      if (!tree.generations.has(generation)) {
        tree.generations.set(generation, [])
      }
      tree.generations.get(generation)!.push(node)

      tree.maxGeneration = Math.max(tree.maxGeneration, generation)
      tree.minGeneration = Math.min(tree.minGeneration, generation)
    }

    // Second pass: add spouses that are in different families (married-in)
    for (const person of familyMembers) {
      if (!person.id) continue

      const spouses = getSpouses(person.id)
      for (const spouse of spouses) {
        if (!spouse.id) continue

        // If spouse not already in tree (from different family), add them
        if (!tree.personNodes.has(spouse.id)) {
          const personNode = tree.personNodes.get(person.id)
          const generation = personNode?.generation ?? (spouse.treeGeneration ?? 0)
          console.log(`[buildTree] Married-in: ${spouse.firstName} ${spouse.lastName} (family ${spouse.familyId}) -> gen ${generation} (spouse of ${person.firstName} ${person.lastName} gen ${personNode?.generation})`)

          const spouseNode: PersonNode = {
            type: 'person',
            id: `p_${spouse.id}`,
            generation,
            x: 0,
            y: 0,
            person: spouse,
            isMarriedIn: true,  // This spouse married into the family
            marriageIds: [],
            primaryMarriageId: undefined,
            isBoundaryNode: false,
            boundaryFamilyName: getFamilyNameById(spouse.familyId),
            isExpanded: false
          }

          tree.personNodes.set(spouse.id, spouseNode)

          if (!tree.generations.has(generation)) {
            tree.generations.set(generation, [])
          }
          tree.generations.get(generation)!.push(spouseNode)

          tree.maxGeneration = Math.max(tree.maxGeneration, generation)
          tree.minGeneration = Math.min(tree.minGeneration, generation)
        }
      }
    }

    // Third pass: create marriage nodes and link children
    for (const person of familyMembers) {
      if (!person.id) continue

      const personNode = tree.personNodes.get(person.id)
      if (!personNode) continue

      const spouses = getSpousesOrdered(person.id)

      if (spouses.length > 0) {
        spouses.forEach((spouse, idx) => {
          if (!spouse.id) return

          const mKey = marriageKey(person.id!, spouse.id)

          // Skip if already created from other spouse's perspective
          if (createdMarriages.has(mKey)) {
            // Just add the marriage ID to this person's list
            if (!personNode.marriageIds.includes(mKey)) {
              personNode.marriageIds.push(mKey)
              if (idx === 0) personNode.primaryMarriageId = mKey
            }
            return
          }

          createdMarriages.add(mKey)

          const children = getChildren(person.id!, spouse.id)
          const childrenIds = children.map(c => c.id!).filter(id => tree.personNodes.has(id))

          const marriageNode: MarriageNode = {
            type: 'marriage',
            id: mKey,
            generation: personNode.generation,
            x: 0,
            y: 0,
            spouse1Id: person.id!,
            spouse2Id: spouse.id,
            childrenIds,
            marriageOrder: idx + 1
          }
          tree.marriageNodes.set(mKey, marriageNode)

          // Add marriage to both spouses
          if (!personNode.marriageIds.includes(mKey)) {
            personNode.marriageIds.push(mKey)
            if (idx === 0) personNode.primaryMarriageId = mKey
          }
          const spouseNode = tree.personNodes.get(spouse.id)
          if (spouseNode && !spouseNode.marriageIds.includes(mKey)) {
            spouseNode.marriageIds.push(mKey)
            if (!spouseNode.primaryMarriageId) spouseNode.primaryMarriageId = mKey
          }
        })

        // Check for single-parent children (not shared with any spouse)
        const spouseIds = spouses.map(s => s.id!).filter(id => id !== undefined)
        const singleParentChildren = getSingleParentChildren(person.id!, spouseIds)
        if (singleParentChildren.length > 0) {
          const spKey = singleParentKey(person.id!)
          if (!createdMarriages.has(spKey)) {
            createdMarriages.add(spKey)
            const childrenIds = singleParentChildren.map(c => c.id!).filter(id => tree.personNodes.has(id))

            const singleParentNode: MarriageNode = {
              type: 'marriage',
              id: spKey,
              generation: personNode.generation,
              x: 0,
              y: 0,
              spouse1Id: person.id!,
              spouse2Id: null,
              childrenIds,
              marriageOrder: spouses.length + 1
            }
            tree.marriageNodes.set(spKey, singleParentNode)
            personNode.marriageIds.push(spKey)
          }
        }
      } else {
        // No spouses - check for children (single parent)
        const children = getAllChildren(person.id!)
        if (children.length > 0) {
          const spKey = singleParentKey(person.id!)
          if (!createdMarriages.has(spKey)) {
            createdMarriages.add(spKey)
            const childrenIds = children.map(c => c.id!).filter(id => tree.personNodes.has(id))

            const singleParentNode: MarriageNode = {
              type: 'marriage',
              id: spKey,
              generation: personNode.generation,
              x: 0,
              y: 0,
              spouse1Id: person.id!,
              spouse2Id: null,
              childrenIds,
              marriageOrder: 1
            }
            tree.marriageNodes.set(spKey, singleParentNode)
            personNode.marriageIds.push(spKey)
            personNode.primaryMarriageId = spKey
          }
        }
      }
    }

    // Also add parents of married-in spouses (in-laws) if they exist in the data
    // This is done as a separate pass to include in-law parents
    const marriedInSpouses = Array.from(tree.personNodes.values()).filter(n => n.isMarriedIn)
    for (const spouseNode of marriedInSpouses) {
      const spouseId = spouseNode.person.id
      if (!spouseId) continue

      // Find parents of this spouse
      const parentRelations = allRelationships.value.filter(rel => {
        const type = getRelationType(rel, spouseId)
        return type === 'child' && (rel.personId1 === spouseId || rel.personId2 === spouseId)
      })

      for (const rel of parentRelations) {
        const parentId = getOtherPersonId(rel, spouseId)
        const parent = allPersons.value.find(p => p.id === parentId)
        if (!parent || tree.personNodes.has(parentId)) continue

        // Add parent node
        const parentGen = spouseNode.generation - 1
        console.log(`[buildTree] In-law parent: ${parent.firstName} ${parent.lastName} (family ${parent.familyId}) -> gen ${parentGen} (parent of ${spouseNode.person.firstName} ${spouseNode.person.lastName} gen ${spouseNode.generation})`)
        const parentNode: PersonNode = {
          type: 'person',
          id: `p_${parentId}`,
          generation: parentGen,
          x: 0,
          y: 0,
          person: parent,
          isMarriedIn: false,  // In-law parents are not "married-in"
          marriageIds: [],
          primaryMarriageId: undefined,
          isBoundaryNode: false,
          boundaryFamilyName: getFamilyNameById(parent.familyId),
          isExpanded: false
        }
        tree.personNodes.set(parentId, parentNode)

        if (!tree.generations.has(parentGen)) {
          tree.generations.set(parentGen, [])
        }
        tree.generations.get(parentGen)!.push(parentNode)
        tree.minGeneration = Math.min(tree.minGeneration, parentGen)

        // Check if parent has a spouse (other in-law parent)
        const parentSpouses = getSpouses(parentId)
        if (parentSpouses.length > 0) {
          const otherParent = parentSpouses[0]
          if (otherParent.id && !tree.personNodes.has(otherParent.id)) {
            const otherParentNode: PersonNode = {
              type: 'person',
              id: `p_${otherParent.id}`,
              generation: parentGen,
              x: 0,
              y: 0,
              person: otherParent,
              isMarriedIn: false,
              marriageIds: [],
              primaryMarriageId: undefined,
              isBoundaryNode: false,
              boundaryFamilyName: getFamilyNameById(otherParent.familyId),
              isExpanded: false
            }
            tree.personNodes.set(otherParent.id, otherParentNode)

            if (!tree.generations.has(parentGen)) {
              tree.generations.set(parentGen, [])
            }
            tree.generations.get(parentGen)!.push(otherParentNode)

            // Create marriage node for in-law parents
            const mKey = marriageKey(parentId, otherParent.id)
            if (!createdMarriages.has(mKey)) {
              createdMarriages.add(mKey)
              const marriageNode: MarriageNode = {
                type: 'marriage',
                id: mKey,
                generation: parentGen,
                x: 0,
                y: 0,
                spouse1Id: parentId,
                spouse2Id: otherParent.id,
                childrenIds: [spouseId],
                marriageOrder: 1
              }
              tree.marriageNodes.set(mKey, marriageNode)
              parentNode.marriageIds.push(mKey)
              parentNode.primaryMarriageId = mKey
              otherParentNode.marriageIds.push(mKey)
              otherParentNode.primaryMarriageId = mKey
            }
          }
        } else {
          // Single in-law parent
          const spKey = singleParentKey(parentId)
          if (!createdMarriages.has(spKey)) {
            createdMarriages.add(spKey)
            const singleNode: MarriageNode = {
              type: 'marriage',
              id: spKey,
              generation: parentGen,
              x: 0,
              y: 0,
              spouse1Id: parentId,
              spouse2Id: null,
              childrenIds: [spouseId],
              marriageOrder: 1
            }
            tree.marriageNodes.set(spKey, singleNode)
            parentNode.marriageIds.push(spKey)
            parentNode.primaryMarriageId = spKey
          }
        }
      }
    }

    return tree
  }

  /**
   * Build tree from any person - no family filtering
   * This is the profile-centric approach where tree is built from a person
   * following ALL relationships regardless of familyId
   * NOTE: This is the OLD method - prefer buildTreeByStoredLayout for consistent positioning
   */
  function buildTreeFromPerson(startPersonId: number): FamilyTreeData {
    const startPerson = allPersons.value.find(p => p.id === startPersonId)
    if (!startPerson) {
      return {
        familyName: 'Unknown',
        rootCouple: null,
        rootPerson: null,
        personNodes: new Map(),
        marriageNodes: new Map(),
        generations: new Map(),
        maxGeneration: 0,
        minGeneration: 0
      }
    }

    // Find the oldest ancestor by walking up parent relationships
    let rootPerson = startPerson
    const visitedUp = new Set<number>([startPersonId])

    // Find parents using the same logic as hasParents - use getRelationType for consistency
    const findParents = (personId: number): Person[] => {
      const parentRelations = allRelationships.value.filter(rel => {
        // A person has parents when getRelationType returns 'child' (meaning "I am a child")
        const type = getRelationType(rel, personId)
        return type === 'child' && (rel.personId1 === personId || rel.personId2 === personId)
      })

      // Get the other person in each relationship (the parent)
      const parentIds = parentRelations.map(rel => getOtherPersonId(rel, personId))

      return allPersons.value.filter(p => p.id && parentIds.includes(p.id))
    }

    // Walk up to find oldest ancestor
    let current = startPerson
    while (current && current.id) {
      const parents = findParents(current.id)
      const unvisitedParent = parents.find(p => p.id && !visitedUp.has(p.id))
      if (unvisitedParent && unvisitedParent.id) {
        visitedUp.add(unvisitedParent.id)
        rootPerson = unvisitedParent
        current = unvisitedParent
      } else {
        break
      }
    }

    // Now build tree from rootPerson using BFS - NO family filtering
    const tree: FamilyTreeData = {
      familyName: rootPerson.lastName || 'Tree',
      rootCouple: null,
      rootPerson: null,
      personNodes: new Map(),
      marriageNodes: new Map(),
      generations: new Map(),
      maxGeneration: 0,
      minGeneration: 0
    }

    const marriageKey = (id1: number, id2: number) => `m_${Math.min(id1, id2)}_${Math.max(id1, id2)}`
    const singleParentKey = (id: number) => `sp_${id}`

    // Track which persons are blood relatives (not married-in)
    // Blood relatives: the root, root's ancestors, root's descendants
    // Married-in: spouses of blood relatives
    const bloodRelatives = new Set<number>()

    const addPersonNode = (person: Person, generation: number, marriageId?: string, isMarriedIn: boolean = false): PersonNode => {
      // Use person.treeGeneration if set, otherwise use computed generation
      const effectiveGeneration = person.treeGeneration ?? generation
      const node: PersonNode = {
        type: 'person',
        id: `p_${person.id}`,
        generation: effectiveGeneration,
        x: 0,
        y: 0,
        person,
        isMarriedIn: isMarriedIn,
        marriageIds: marriageId ? [marriageId] : [],
        primaryMarriageId: marriageId,
        isBoundaryNode: false,
        boundaryFamilyName: undefined,
        isExpanded: false
      }
      tree.personNodes.set(person.id!, node)

      if (!tree.generations.has(effectiveGeneration)) {
        tree.generations.set(effectiveGeneration, [])
      }
      tree.generations.get(effectiveGeneration)!.push(node)

      tree.maxGeneration = Math.max(tree.maxGeneration, effectiveGeneration)
      tree.minGeneration = Math.min(tree.minGeneration, effectiveGeneration)

      return node
    }

    interface QueueItem {
      personId: number
      spouseId?: number
      generation: number
    }

    const visited = new Set<number>()
    const queue: QueueItem[] = []

    // Mark root and all ancestors as blood relatives
    bloodRelatives.add(rootPerson.id!)
    for (const ancestorId of visitedUp) {
      bloodRelatives.add(ancestorId)
    }

    // Start with root person and their spouse if any
    const rootSpouses = getSpouses(rootPerson.id!)
    if (rootSpouses.length > 0) {
      const spouse = rootSpouses[0]
      tree.rootCouple = { spouse1: rootPerson, spouse2: spouse }
      const mKey = marriageKey(rootPerson.id!, spouse.id!)

      addPersonNode(rootPerson, 0, mKey, false)  // Root is NOT married-in
      addPersonNode(spouse, 0, mKey, true)  // Spouse IS married-in
      visited.add(rootPerson.id!)
      visited.add(spouse.id!)

      const marriageNode: MarriageNode = {
        type: 'marriage',
        id: mKey,
        generation: 0,
        x: 0,
        y: 0,
        spouse1Id: rootPerson.id!,
        spouse2Id: spouse.id!,
        childrenIds: [],
        marriageOrder: 1
      }
      tree.marriageNodes.set(mKey, marriageNode)

      queue.push({ personId: rootPerson.id!, spouseId: spouse.id!, generation: 0 })
    } else {
      tree.rootPerson = rootPerson
      const children = getAllChildren(rootPerson.id!)
      if (children.length > 0) {
        const spKey = singleParentKey(rootPerson.id!)
        addPersonNode(rootPerson, 0, spKey, false)  // Root is NOT married-in
        const singleNode: MarriageNode = {
          type: 'marriage',
          id: spKey,
          generation: 0,
          x: 0,
          y: 0,
          spouse1Id: rootPerson.id!,
          spouse2Id: null,
          childrenIds: [],
          marriageOrder: 1
        }
        tree.marriageNodes.set(spKey, singleNode)
      } else {
        addPersonNode(rootPerson, 0, undefined, false)  // Root is NOT married-in
      }
      visited.add(rootPerson.id!)
      queue.push({ personId: rootPerson.id!, generation: 0 })
    }

    // BFS to build tree - follow ALL relationships
    while (queue.length > 0) {
      const { personId, spouseId, generation } = queue.shift()!

      // Get children based on context
      let children: Person[]
      if (spouseId !== undefined) {
        // Get shared children for this marriage
        children = getChildren(personId, spouseId)
      } else {
        // Check if this person has spouses
        const personSpouses = getSpouses(personId)
        if (personSpouses.length > 0) {
          // Person has spouses - get only single-parent children (not shared with any spouse)
          const spouseIds = personSpouses.map(s => s.id!).filter(id => id !== undefined)
          children = getSingleParentChildren(personId, spouseIds)
        } else {
          // Person has no spouses - get all children
          children = getAllChildren(personId)
        }
      }

      children.sort((a, b) => {
        if (!a.birthDate && !b.birthDate) return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)
        if (!a.birthDate) return 1
        if (!b.birthDate) return -1
        return a.birthDate.localeCompare(b.birthDate)
      })

      // Update marriage node with children
      if (spouseId !== undefined) {
        const mKey = marriageKey(personId, spouseId)
        const marriage = tree.marriageNodes.get(mKey)
        if (marriage) {
          marriage.childrenIds = children.map(c => c.id!)
        }
      } else if (children.length > 0) {
        const spKey = singleParentKey(personId)
        const marriage = tree.marriageNodes.get(spKey)
        if (marriage) {
          marriage.childrenIds = children.map(c => c.id!)
        }
      }

      const childGen = generation + 1

      for (const child of children) {
        if (!child.id || visited.has(child.id)) continue
        visited.add(child.id)

        const childSpouses = getSpousesOrdered(child.id)

        if (childSpouses.length > 0) {
          const childId = child.id!
          // Mark child as blood relative (descended from root)
          bloodRelatives.add(childId)
          const orderedSpouses = childSpouses.slice(0, 3)
          const primarySpouse = orderedSpouses[0]
          if (!primarySpouse.id) continue
          const primaryMKey = marriageKey(childId, primarySpouse.id)

          const childNode = addPersonNode(child, childGen, primaryMKey, false)  // Child is NOT married-in

          orderedSpouses.forEach((spouse, spouseIndex) => {
            if (!spouse.id) return
            const spouseId = spouse.id
            const mKey = marriageKey(childId, spouseId)
            const marriageOrder = spouseIndex + 1

            if (!childNode.marriageIds.includes(mKey)) {
              childNode.marriageIds.push(mKey)
            }

            if (!visited.has(spouseId)) {
              visited.add(spouseId)
              const spouseNode = addPersonNode(spouse, childGen, mKey, true)  // Spouse IS married-in
              if (!spouseNode.marriageIds.includes(mKey)) {
                spouseNode.marriageIds.push(mKey)
              }

              // Also add spouse's parents (in-laws) if they exist
              // This allows showing parents of married-in persons
              const spouseParents = findParents(spouseId)
              for (const spouseParent of spouseParents) {
                if (spouseParent.id && !visited.has(spouseParent.id)) {
                  visited.add(spouseParent.id)
                  // Place spouse's parents one generation above the spouse
                  const spouseParentGen = childGen - 1

                  // Check if spouse parent has a spouse (in-law's spouse)
                  const spouseParentSpouses = getSpouses(spouseParent.id)
                  if (spouseParentSpouses.length > 0) {
                    const spouseParentSpouse = spouseParentSpouses[0]
                    if (spouseParentSpouse.id) {
                      const inLawMKey = marriageKey(spouseParent.id, spouseParentSpouse.id)
                      addPersonNode(spouseParent, spouseParentGen, inLawMKey, false)  // In-law parent is NOT married-in

                      if (!visited.has(spouseParentSpouse.id)) {
                        visited.add(spouseParentSpouse.id)
                        addPersonNode(spouseParentSpouse, spouseParentGen, inLawMKey, false)  // In-law's spouse is NOT married-in
                      }

                      // Create marriage node for in-laws
                      if (!tree.marriageNodes.has(inLawMKey)) {
                        const inLawMarriageNode: MarriageNode = {
                          type: 'marriage',
                          id: inLawMKey,
                          generation: spouseParentGen,
                          x: 0,
                          y: 0,
                          spouse1Id: spouseParent.id,
                          spouse2Id: spouseParentSpouse.id,
                          childrenIds: [spouseId], // The spouse is their child
                          marriageOrder: 1
                        }
                        tree.marriageNodes.set(inLawMKey, inLawMarriageNode)
                      }
                    }
                  } else {
                    // Single parent in-law
                    const spKey = singleParentKey(spouseParent.id)
                    addPersonNode(spouseParent, spouseParentGen, spKey, false)  // In-law parent is NOT married-in

                    if (!tree.marriageNodes.has(spKey)) {
                      const singleInLawNode: MarriageNode = {
                        type: 'marriage',
                        id: spKey,
                        generation: spouseParentGen,
                        x: 0,
                        y: 0,
                        spouse1Id: spouseParent.id,
                        spouse2Id: null,
                        childrenIds: [spouseId],
                        marriageOrder: 1
                      }
                      tree.marriageNodes.set(spKey, singleInLawNode)
                    }
                  }
                }
              }
            } else {
              const existingSpouseNode = tree.personNodes.get(spouseId)
              if (existingSpouseNode && !existingSpouseNode.marriageIds.includes(mKey)) {
                existingSpouseNode.marriageIds.push(mKey)
              }
            }

            const marriageChildren = getChildren(childId, spouseId)
            const oldestChildBirthDate = marriageChildren.reduce<string | undefined>(
              (oldest, c) => c.birthDate && (!oldest || c.birthDate < oldest) ? c.birthDate : oldest,
              undefined
            )

            const marriageNode: MarriageNode = {
              type: 'marriage',
              id: mKey,
              generation: childGen,
              x: 0,
              y: 0,
              spouse1Id: childId,
              spouse2Id: spouseId,
              childrenIds: [],
              marriageOrder,
              oldestChildBirthDate
            }
            tree.marriageNodes.set(mKey, marriageNode)

            queue.push({ personId: childId, spouseId: spouseId, generation: childGen })
          })

          // Also check for single-parent children (not shared with any spouse)
          const spouseIds = orderedSpouses.map(s => s.id!).filter(id => id !== undefined)
          const singleParentChildrenOfMarried = getSingleParentChildren(childId, spouseIds)
          if (singleParentChildrenOfMarried.length > 0) {
            // Create single-parent marriage node for these children
            const spKey = singleParentKey(childId)
            if (!tree.marriageNodes.has(spKey)) {
              const singleParentMarriageNode: MarriageNode = {
                type: 'marriage',
                id: spKey,
                generation: childGen,
                x: 0,
                y: 0,
                spouse1Id: childId,
                spouse2Id: null,
                childrenIds: [],
                marriageOrder: orderedSpouses.length + 1  // After all marriages
              }
              tree.marriageNodes.set(spKey, singleParentMarriageNode)
              childNode.marriageIds.push(spKey)
            }
            // Queue for processing single-parent children
            queue.push({ personId: childId, generation: childGen })
          }
        } else {
          // Mark child as blood relative even if no spouse
          bloodRelatives.add(child.id!)
          const childDescendants = getAllChildren(child.id)
          if (childDescendants.length > 0) {
            const spKey = singleParentKey(child.id)
            addPersonNode(child, childGen, spKey, false)  // Child is NOT married-in

            const singleParentMarriageNode: MarriageNode = {
              type: 'marriage',
              id: spKey,
              generation: childGen,
              x: 0,
              y: 0,
              spouse1Id: child.id,
              spouse2Id: null,
              childrenIds: [],
              marriageOrder: 1
            }
            tree.marriageNodes.set(spKey, singleParentMarriageNode)

            queue.push({ personId: child.id, generation: childGen })
          } else {
            addPersonNode(child, childGen, undefined, false)  // Child is NOT married-in
          }
        }
      }
    }

    return tree
  }

  /**
   * NEW: Set tree root from a specific person
   * This is the main way to view a tree in profile-centric mode
   * Uses stored layout (treeGeneration/treeOrder) for positioning - same as builder
   */
  function setRootPerson(personId: number, focusOn?: number) {
    rootPersonId.value = personId
    focusPersonId.value = focusOn ?? personId

    // Get person's lastName and familyId for display purposes
    const person = allPersons.value.find(p => p.id === personId)
    if (person) {
      currentFamilyName.value = formatFamilyName(person.lastName)
      currentFamilyId.value = person.familyId ?? null

      // Build tree using stored layout positions (like builder does)
      if (person.familyId && allPersons.value.length > 0) {
        treeData.value = buildTreeByStoredLayout(person.familyId)
      } else if (allPersons.value.length > 0) {
        // Fallback to old method if no familyId
        treeData.value = buildTreeFromPerson(personId)
      }
    }
  }

  // Initialize watchers only once (singleton guard)
  // Without this, each component calling useFamilyTree() would create duplicate watchers
  if (!watchersInitialized) {
    watchersInitialized = true

    // Rebuild tree when family changes (legacy) OR when rootPerson changes (new)
    watch([currentFamilyName, rootPersonId, currentFamilyId], ([newFamily, newRootPerson, newFamilyId]) => {
        if (newFamilyId && allPersons.value.length > 0) {
        treeData.value = buildTreeByStoredLayout(newFamilyId)
      } else if (newRootPerson && allPersons.value.length > 0) {
        treeData.value = buildTreeFromPerson(newRootPerson)
      } else if (newFamily && allPersons.value.length > 0) {
        treeData.value = buildTree(newFamily)
      } else {
        treeData.value = null
      }
    })

    // Also rebuild tree when relationships change (e.g., after adding new connections)
    watch([allRelationships], () => {
      if (currentFamilyId.value && allPersons.value.length > 0) {
        treeData.value = buildTreeByStoredLayout(currentFamilyId.value)
      } else if (rootPersonId.value && allPersons.value.length > 0) {
        treeData.value = buildTreeFromPerson(rootPersonId.value)
      } else if (currentFamilyName.value && allPersons.value.length > 0) {
        treeData.value = buildTree(currentFamilyName.value)
      }
    }, { deep: true })
  }

  // Set current family with optional focus person for smooth transition
  function setFamily(familyName: string, focusOnPersonId?: number) {
    focusPersonId.value = focusOnPersonId ?? null
    expandedBoundaries.value = new Set()
    // Format for display, find by normalized name
    currentFamilyName.value = formatFamilyName(familyName)

    // Also set family ID if we can find the family record
    const familyId = getFamilyIdByName(familyName)
    currentFamilyId.value = familyId ?? null
  }

  // Set current family by ID
  function setFamilyById(familyId: number, focusOnPersonId?: number) {
    const family = allFamiliesData.value.find(f => f.id === familyId)
    if (family) {
      focusPersonId.value = focusOnPersonId ?? null
      expandedBoundaries.value = new Set()
      currentFamilyName.value = formatFamilyName(family.name)
      currentFamilyId.value = familyId
    }
  }

  // Create a new family and set it as current
  async function createNewFamily(name: string, birthPlace?: string): Promise<number> {
    const familyId = await familyRepository.create({ name, birthPlace })

    // Reload families
    allFamiliesData.value = await familyRepository.getAll()

    // Set the new family as current (format for display)
    currentFamilyName.value = formatFamilyName(name)
    currentFamilyId.value = familyId

    // Clear tree data since it's a new family with no people yet
    treeData.value = null

    return familyId
  }

  // Clear current family selection
  function clearFamily() {
    currentFamilyName.value = null
    currentFamilyId.value = null
    rootPersonId.value = null  // Also clear profile-centric root
    treeData.value = null
    focusPersonId.value = null
    expandedBoundaries.value = new Set()
  }

  // Refresh tree data
  async function refresh() {
    await loadData()
    // Prefer stored layout mode if familyId is set
    if (currentFamilyId.value) {
      treeData.value = buildTreeByStoredLayout(currentFamilyId.value)
    } else if (rootPersonId.value) {
      // Fallback to traversal method
      treeData.value = buildTreeFromPerson(rootPersonId.value)
    } else if (currentFamilyName.value) {
      treeData.value = buildTree(currentFamilyName.value)
    }
  }

  // Toggle cross-family boundary expansion
  function toggleBoundaryExpansion(personId: number) {
    const newSet = new Set(expandedBoundaries.value)
    if (newSet.has(personId)) {
      newSet.delete(personId)
    } else {
      newSet.add(personId)
    }
    expandedBoundaries.value = newSet
    // Rebuild tree with new expansion state
    if (currentFamilyId.value) {
      treeData.value = buildTreeByStoredLayout(currentFamilyId.value)
    } else if (rootPersonId.value) {
      treeData.value = buildTreeFromPerson(rootPersonId.value)
    } else if (currentFamilyName.value) {
      treeData.value = buildTree(currentFamilyName.value)
    }
  }

  return {
    // State
    currentFamilyName,
    currentFamilyId,
    rootPersonId,  // NEW: Profile-centric root
    allFamilies,
    allFamiliesData,
    accessibleFamilies,
    treeData,
    isLoading,
    allPersons,
    allRelationships,
    treePersons,
    familyPersons,
    focusPersonId,
    profilePictures,

    // Actions
    loadData,
    setFamily,
    setFamilyById,
    setRootPerson,  // NEW: Profile-centric tree building
    createNewFamily,
    clearFamily,
    refresh,
    buildTree,
    buildTreeFromPerson,  // Build tree from any person (traversal-based)
    buildTreeByStoredLayout,  // NEW: Build tree using stored treeGeneration/treeOrder
    toggleBoundaryExpansion,

    // Helpers
    getSpouses,
    getChildren,
    hasParents,
    getFamilyNameById,
    getFamilyIdByName,
    hasAccessToFamily
  }
}
