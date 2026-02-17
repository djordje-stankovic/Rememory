import { ref, computed } from 'vue'
import type { Person } from '../types'
import type { GenerationZone, DraggingNode, PendingConnectionDrag } from '../types/treeBuilder'
import { GENERATION_CONFIG, getGenerationLabel } from '../types/treeBuilder'
import { personRepository } from '../db/repositories/PersonRepository'
import { relationshipRepository } from '../db/repositories/RelationshipRepository'
import { syncPersonToLifeEvents } from '../services/lifeEventSync'
import { useFamilyTree } from './useFamilyTree'

// Global state for generation-based tree
const isDraggingNewNode = ref(false)
const draggingNode = ref<DraggingNode | null>(null)
const isConnecting = ref(false)
const connectionDrag = ref<PendingConnectionDrag | null>(null)
const generationZones = ref<GenerationZone[]>([])

export function useGenerationTree() {
  const { allPersons, refresh, currentFamilyId } = useFamilyTree()

  // Get all persons in the current tree grouped by generation
  // Include persons with treeGeneration set OR in current family
  const personsByGeneration = computed(() => {
    const map = new Map<number, Person[]>()

    for (const person of allPersons.value) {
      // Include if: has treeGeneration set, OR matches current family (if set)
      const hasTreenGeneration = person.treeGeneration !== undefined
      const matchesFamily = currentFamilyId.value ? person.familyId === currentFamilyId.value : true

      if (!hasTreenGeneration && !matchesFamily) continue

      const gen = person.treeGeneration ?? 0
      if (!map.has(gen)) {
        map.set(gen, [])
      }
      map.get(gen)!.push(person)
    }

    // Sort each generation by treeOrder
    for (const [, persons] of map.entries()) {
      persons.sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))
    }

    return map
  })

  // Get the range of occupied generations
  const occupiedGenerations = computed(() => {
    const gens = Array.from(personsByGeneration.value.keys())
    if (gens.length === 0) return { min: 0, max: 0 }
    return {
      min: Math.min(...gens),
      max: Math.max(...gens)
    }
  })

  // Calculate which generations are unlocked for adding new nodes
  // Rule: Can only add to existing generations OR the next adjacent generation
  const unlockedGenerations = computed(() => {
    const occupied = new Set(personsByGeneration.value.keys())
    const unlocked = new Set<number>()

    // If no persons yet, only generation 0 is unlocked
    if (occupied.size === 0) {
      unlocked.add(0)
      return unlocked
    }

    // All occupied generations are unlocked
    for (const gen of occupied) {
      unlocked.add(gen)
    }

    // Add adjacent generations (one above and one below the range)
    const { min, max } = occupiedGenerations.value
    if (min > GENERATION_CONFIG.maxAncestorGen) {
      unlocked.add(min - 1)
    }
    if (max < GENERATION_CONFIG.maxDescendantGen) {
      unlocked.add(max + 1)
    }

    return unlocked
  })

  // Build generation zones for visual display
  function buildGenerationZones(_canvasHeight: number, centerY: number): GenerationZone[] {
    const zones: GenerationZone[] = []
    const zoneHeight = GENERATION_CONFIG.zoneHeight

    // Determine range of generations to show
    const { min, max } = occupiedGenerations.value
    const showMin = Math.min(min - 1, GENERATION_CONFIG.maxAncestorGen)
    const showMax = Math.max(max + 1, GENERATION_CONFIG.maxDescendantGen)

    // Build zones centered around generation 0
    for (let gen = showMin; gen <= showMax; gen++) {
      const yCenter = centerY + (gen * zoneHeight)
      zones.push({
        generation: gen,
        yStart: yCenter - zoneHeight / 2,
        yEnd: yCenter + zoneHeight / 2,
        isUnlocked: unlockedGenerations.value.has(gen),
        label: getGenerationLabel(gen)
      })
    }

    generationZones.value = zones
    return zones
  }

  // Get which generation zone a Y position falls into
  function getGenerationAtY(y: number): number | null {
    for (const zone of generationZones.value) {
      if (y >= zone.yStart && y < zone.yEnd) {
        return zone.generation
      }
    }
    return null
  }

  // Check if a generation is valid for dropping
  function canDropAtGeneration(generation: number): boolean {
    return unlockedGenerations.value.has(generation)
  }

  // Start dragging a new node
  function startDraggingNewNode(x: number, y: number) {
    isDraggingNewNode.value = true
    draggingNode.value = {
      tempId: `drag_${Date.now()}`,
      x,
      y,
      targetGeneration: getGenerationAtY(y),
      isValidDrop: false
    }
    updateDraggingNode(x, y)
  }

  // Update dragging node position
  function updateDraggingNode(x: number, y: number) {
    if (!draggingNode.value) return

    const targetGen = getGenerationAtY(y)
    const isValid = targetGen !== null && canDropAtGeneration(targetGen)

    draggingNode.value = {
      ...draggingNode.value,
      x,
      y,
      targetGeneration: targetGen,
      isValidDrop: isValid
    }
  }

  // Finish dragging - returns generation if valid drop, null otherwise
  function finishDraggingNewNode(): { generation: number; x: number } | null {
    if (!draggingNode.value || !draggingNode.value.isValidDrop) {
      cancelDragging()
      return null
    }

    const result = {
      generation: draggingNode.value.targetGeneration!,
      x: draggingNode.value.x
    }

    cancelDragging()
    return result
  }

  // Cancel dragging
  function cancelDragging() {
    isDraggingNewNode.value = false
    draggingNode.value = null
  }

  // Start connecting two nodes
  function startConnection(fromPersonId: number, fromX: number, fromY: number) {
    isConnecting.value = true
    connectionDrag.value = {
      fromPersonId,
      fromX,
      fromY,
      toX: fromX,
      toY: fromY,
      toPersonId: undefined
    }
  }

  // Update connection drag position
  function updateConnection(toX: number, toY: number, hoverPersonId?: number) {
    if (!connectionDrag.value) return

    connectionDrag.value = {
      ...connectionDrag.value,
      toX,
      toY,
      toPersonId: hoverPersonId
    }
  }

  // Finish connection - returns the two person IDs if valid
  function finishConnection(): { fromId: number; toId: number } | null {
    if (!connectionDrag.value || !connectionDrag.value.toPersonId) {
      cancelConnection()
      return null
    }

    const result = {
      fromId: connectionDrag.value.fromPersonId,
      toId: connectionDrag.value.toPersonId
    }

    cancelConnection()
    return result
  }

  // Cancel connection
  function cancelConnection() {
    isConnecting.value = false
    connectionDrag.value = null
  }

  // Calculate the next available treeOrder for a generation
  function getNextOrderInGeneration(generation: number): number {
    const persons = personsByGeneration.value.get(generation) || []
    if (persons.length === 0) return 0

    const maxOrder = Math.max(...persons.map(p => p.treeOrder ?? 0))
    return maxOrder + 1
  }

  // Save a new person with generation placement
  async function savePersonWithGeneration(
    personData: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>,
    generation: number,
    order?: number
  ): Promise<number> {
    const treeOrder = order ?? getNextOrderInGeneration(generation)

    const fullData = {
      ...personData,
      treeGeneration: generation,
      treeOrder
    }

    const personId = await personRepository.create(fullData)

    // Auto-sync person details to life events
    syncPersonToLifeEvents(personId).catch(err =>
      console.error('[lifeEventSync] Failed:', err)
    )

    await refresh()
    return personId
  }

  // Update a person's generation placement
  async function updatePersonGeneration(personId: number, generation: number, order?: number) {
    const treeOrder = order ?? getNextOrderInGeneration(generation)

    await personRepository.update(personId, {
      treeGeneration: generation,
      treeOrder
    })
    await refresh()
  }

  // Create a relationship between two persons
  async function createConnection(
    fromPersonId: number,
    toPersonId: number,
    type: 'parent' | 'child' | 'spouse'
  ) {
    // Determine the actual relationship type to store
    // If fromPerson is "parent" of toPerson, store as: fromPerson IS_PARENT_OF toPerson
    let relType: 'parent' | 'child' | 'spouse'

    if (type === 'parent') {
      // fromPerson is parent of toPerson
      relType = 'parent'
    } else if (type === 'child') {
      // fromPerson is child of toPerson, so toPerson is parent of fromPerson
      relType = 'child'
    } else {
      relType = 'spouse'
    }

    try {
      await relationshipRepository.create(fromPersonId, toPersonId, relType)
      await refresh()
    } catch (error) {
      if (error instanceof Error && error.message === 'Relationship already exists') {
        console.log('Relationship already exists between', fromPersonId, 'and', toPersonId)
        // Just refresh to show current state
        await refresh()
      } else {
        throw error
      }
    }
  }

  /**
   * Recalculate tree layout to minimize overlaps and group related persons together.
   * This function reassigns treeOrder for all persons based on their relationships.
   *
   * Algorithm:
   * 1. Find all spouse pairs and parent-child relationships
   * 2. For each generation, sort persons so that:
   *    - Spouses are next to each other
   *    - Parents are horizontally aligned above their children
   *    - Connected family units are grouped together
   */
  async function recalculateTreeLayout() {
    const { allRelationships } = useFamilyTree()

    // Build relationship maps
    const spouseMap = new Map<number, number>() // personId -> spouseId
    const childToParents = new Map<number, number[]>() // childId -> [parentIds]
    const parentToChildren = new Map<number, number[]>() // parentId -> [childIds]

    for (const rel of allRelationships.value) {
      if (rel.type === 'spouse') {
        spouseMap.set(rel.personId1, rel.personId2)
        spouseMap.set(rel.personId2, rel.personId1)
      } else if (rel.type === 'parent') {
        // personId1 is parent of personId2
        if (!childToParents.has(rel.personId2)) childToParents.set(rel.personId2, [])
        childToParents.get(rel.personId2)!.push(rel.personId1)

        if (!parentToChildren.has(rel.personId1)) parentToChildren.set(rel.personId1, [])
        parentToChildren.get(rel.personId1)!.push(rel.personId2)
      } else if (rel.type === 'child') {
        // personId1 is child of personId2
        if (!childToParents.has(rel.personId1)) childToParents.set(rel.personId1, [])
        childToParents.get(rel.personId1)!.push(rel.personId2)

        if (!parentToChildren.has(rel.personId2)) parentToChildren.set(rel.personId2, [])
        parentToChildren.get(rel.personId2)!.push(rel.personId1)
      }
    }

    // Get all generations sorted
    const generations = Array.from(personsByGeneration.value.keys()).sort((a, b) => a - b)

    // Process from top (oldest) generation down
    // This ensures parents are positioned before children
    const newOrders = new Map<number, number>() // personId -> new treeOrder
    const processedInGen = new Map<number, Set<number>>() // generation -> processed personIds

    for (const gen of generations) {
      processedInGen.set(gen, new Set())
    }

    // Helper to get average X position of children (for positioning parents)
    const getChildrenAverageOrder = (parentId: number): number | null => {
      const children = parentToChildren.get(parentId) || []
      if (children.length === 0) return null

      const childOrders = children
        .map(cid => newOrders.get(cid))
        .filter((o): o is number => o !== undefined)

      if (childOrders.length === 0) return null
      return childOrders.reduce((a, b) => a + b, 0) / childOrders.length
    }

    // Process generations from bottom to top first pass (to know children positions)
    // Then top to bottom to position parents above children

    // First pass: assign initial orders bottom-up based on existing order
    for (const gen of [...generations].reverse()) {
      const persons = personsByGeneration.value.get(gen) || []
      // Sort by existing treeOrder initially
      const sorted = [...persons].sort((a, b) => (a.treeOrder ?? 0) - (b.treeOrder ?? 0))

      let order = 0
      for (const person of sorted) {
        if (!person.id) continue
        newOrders.set(person.id, order)
        order++
      }
    }

    // Second pass: reorder to group spouses and align parents with children
    for (const gen of generations) {
      const persons = personsByGeneration.value.get(gen) || []
      if (persons.length === 0) continue

      const processed = new Set<number>()
      const orderedUnits: { persons: Person[], targetOrder: number }[] = []

      for (const person of persons) {
        if (!person.id || processed.has(person.id)) continue

        // Create a "unit" - person + their spouse if they have one
        const unit: Person[] = [person]
        processed.add(person.id)

        const spouseId = spouseMap.get(person.id)
        if (spouseId) {
          const spouse = persons.find(p => p.id === spouseId)
          if (spouse && !processed.has(spouseId)) {
            unit.push(spouse)
            processed.add(spouseId)
          }
        }

        // Calculate target order based on children's positions
        let targetOrder = 0
        let hasChildBasedOrder = false

        for (const p of unit) {
          if (!p.id) continue
          const childAvg = getChildrenAverageOrder(p.id)
          if (childAvg !== null) {
            targetOrder = Math.max(targetOrder, childAvg)
            hasChildBasedOrder = true
          }
        }

        // If no children, use existing order
        if (!hasChildBasedOrder) {
          targetOrder = Math.min(...unit.map(p => newOrders.get(p.id!) ?? 0))
        }

        orderedUnits.push({ persons: unit, targetOrder })
      }

      // Sort units by target order
      orderedUnits.sort((a, b) => a.targetOrder - b.targetOrder)

      // Reassign orders
      let order = 0
      for (const unit of orderedUnits) {
        for (const person of unit.persons) {
          if (person.id) {
            newOrders.set(person.id, order)
            order++
          }
        }
      }
    }

    // Apply new orders to database
    const updates: Promise<unknown>[] = []
    for (const [personId, newOrder] of newOrders) {
      updates.push(
        personRepository.update(personId, { treeOrder: newOrder })
      )
    }

    await Promise.all(updates)
    await refresh()

    console.log('Tree layout recalculated')
  }

  // Get Y position for a generation (for rendering)
  function getYForGeneration(generation: number, centerY: number): number {
    return centerY + (generation * GENERATION_CONFIG.zoneHeight)
  }

  // Get X position for a person based on their order in generation
  function getXForPerson(person: Person, canvasWidth: number): number {
    const generation = person.treeGeneration ?? 0
    const order = person.treeOrder ?? 0
    const personsInGen = personsByGeneration.value.get(generation) || []
    const count = personsInGen.length

    if (count === 0) return canvasWidth / 2

    // Spread persons evenly across the canvas
    const spacing = Math.min(180, canvasWidth / (count + 1))
    const startX = (canvasWidth - (count - 1) * spacing) / 2

    return startX + order * spacing
  }

  /**
   * Repair treeGeneration and treeOrder for a family that has broken/missing values.
   * Uses iterative relaxation to ensure child.gen >= max(parent gens) + 1
   * and spouses share the same generation.
   */
  async function repairFamilyGenerations(familyId: number) {
    const { allRelationships, allPersons: allPersonsRef } = useFamilyTree()

    const familyMembers = allPersonsRef.value.filter(p => p.familyId === familyId)
    if (familyMembers.length === 0) return

    const familyIdSet = new Set(familyMembers.map(p => p.id).filter((id): id is number => id != null))

    // Build parent-child maps and spouse map
    const childToParents = new Map<number, number[]>()
    const spouseMap = new Map<number, Set<number>>()

    for (const rel of allRelationships.value) {
      if (rel.type === 'spouse') {
        if (familyIdSet.has(rel.personId1) || familyIdSet.has(rel.personId2)) {
          if (!spouseMap.has(rel.personId1)) spouseMap.set(rel.personId1, new Set())
          if (!spouseMap.has(rel.personId2)) spouseMap.set(rel.personId2, new Set())
          spouseMap.get(rel.personId1)!.add(rel.personId2)
          spouseMap.get(rel.personId2)!.add(rel.personId1)
        }
      } else if (rel.type === 'parent' || rel.type === 'child') {
        const parentId = rel.type === 'parent' ? rel.personId1 : rel.personId2
        const childId = rel.type === 'parent' ? rel.personId2 : rel.personId1
        if (familyIdSet.has(parentId) || familyIdSet.has(childId)) {
          if (!childToParents.has(childId)) childToParents.set(childId, [])
          childToParents.get(childId)!.push(parentId)
        }
      }
    }

    // Initialize everyone at generation 0
    const generationMap = new Map<number, number>()
    for (const member of familyMembers) {
      if (member.id) generationMap.set(member.id, 0)
    }

    // Iterative relaxation: push children down and equalize spouses until stable
    let changed = true
    let iterations = 0

    while (changed && iterations < 100) {
      changed = false
      iterations++

      for (const member of familyMembers) {
        if (!member.id) continue
        let currentGen = generationMap.get(member.id)!

        // Rule 1: child.gen >= max(parent.gen for parents in family) + 1
        const parents = childToParents.get(member.id)
        if (parents) {
          let maxParentGen = -1
          for (const parentId of parents) {
            if (familyIdSet.has(parentId) && generationMap.has(parentId)) {
              maxParentGen = Math.max(maxParentGen, generationMap.get(parentId)!)
            }
          }
          if (maxParentGen >= 0) {
            const minChildGen = maxParentGen + 1
            if (currentGen < minChildGen) {
              generationMap.set(member.id, minChildGen)
              currentGen = minChildGen
              changed = true
            }
          }
        }

        // Rule 2: spouses share the same (max) generation
        const spouses = spouseMap.get(member.id)
        if (spouses) {
          for (const spouseId of spouses) {
            if (familyIdSet.has(spouseId) && generationMap.has(spouseId)) {
              const spouseGen = generationMap.get(spouseId)!
              if (spouseGen < currentGen) {
                generationMap.set(spouseId, currentGen)
                changed = true
              }
            }
          }
        }
      }
    }

    console.log(`[repairFamilyGenerations] Converged in ${iterations} iterations`)

    // Log generation assignment
    for (const member of familyMembers) {
      if (member.id) {
        console.log(`[repair]   ${member.firstName} ${member.lastName} -> gen ${generationMap.get(member.id)}`)
      }
    }

    // Calculate treeOrder: sort by birth date within each generation, group spouses
    const genGroups = new Map<number, number[]>()
    for (const [pid, gen] of generationMap) {
      if (!genGroups.has(gen)) genGroups.set(gen, [])
      genGroups.get(gen)!.push(pid)
    }

    const orderMap = new Map<number, number>()
    for (const [, pids] of genGroups) {
      const sorted = [...pids].sort((a, b) => {
        const personA = familyMembers.find(p => p.id === a)
        const personB = familyMembers.find(p => p.id === b)
        if (!personA?.birthDate && !personB?.birthDate) return 0
        if (!personA?.birthDate) return 1
        if (!personB?.birthDate) return -1
        return personA.birthDate.localeCompare(personB.birthDate)
      })

      // Group spouses together
      const ordered: number[] = []
      const placed = new Set<number>()
      for (const pid of sorted) {
        if (placed.has(pid)) continue
        ordered.push(pid)
        placed.add(pid)
        const spouses = spouseMap.get(pid) || new Set()
        for (const spouseId of spouses) {
          if (!placed.has(spouseId) && pids.includes(spouseId)) {
            ordered.push(spouseId)
            placed.add(spouseId)
          }
        }
      }

      for (let i = 0; i < ordered.length; i++) {
        orderMap.set(ordered[i], i)
      }
    }

    // Update database
    const updates: Promise<unknown>[] = []
    for (const member of familyMembers) {
      if (!member.id) continue
      const newGen = generationMap.get(member.id) ?? 0
      const newOrder = orderMap.get(member.id) ?? 0
      if (member.treeGeneration !== newGen || member.treeOrder !== newOrder) {
        updates.push(
          personRepository.update(member.id, {
            treeGeneration: newGen,
            treeOrder: newOrder
          })
        )
      }
    }

    await Promise.all(updates)
    console.log(`[repairFamilyGenerations] Updated ${updates.length} persons in family ${familyId}`)
    await refresh()
  }

  return {
    // State
    isDraggingNewNode,
    draggingNode,
    isConnecting,
    connectionDrag,
    generationZones,

    // Computed
    personsByGeneration,
    occupiedGenerations,
    unlockedGenerations,

    // Actions
    buildGenerationZones,
    getGenerationAtY,
    canDropAtGeneration,
    startDraggingNewNode,
    updateDraggingNode,
    finishDraggingNewNode,
    cancelDragging,
    startConnection,
    updateConnection,
    finishConnection,
    cancelConnection,
    getNextOrderInGeneration,
    savePersonWithGeneration,
    updatePersonGeneration,
    createConnection,
    recalculateTreeLayout,
    repairFamilyGenerations,
    getYForGeneration,
    getXForPerson
  }
}
