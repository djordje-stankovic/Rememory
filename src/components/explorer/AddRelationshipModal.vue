<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Person, RelationshipType } from '../../types'
import { relationshipLabels, getDisplayName } from '../../types'

const props = defineProps<{
  show: boolean
  persons: Person[]
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  add: [person1Id: number, person2Id: number, type: RelationshipType]
}>()

const person1Id = ref<number | null>(null)
const person2Id = ref<number | null>(null)
const relationshipType = ref<RelationshipType>('spouse')

const relationshipTypes: RelationshipType[] = [
  'parent', 'child', 'spouse', 'godfather', 'godchild', 'friend'
]

// Reset form when modal opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    person1Id.value = null
    person2Id.value = null
    relationshipType.value = 'spouse'
  }
})

const handleAdd = () => {
  if (!person1Id.value || !person2Id.value || person1Id.value === person2Id.value) {
    return
  }
  emit('add', person1Id.value, person2Id.value, relationshipType.value)
  emit('update:show', false)
}

const handleClose = () => {
  emit('update:show', false)
}

const getPerson = (id: number | null) => {
  if (!id) return null
  return props.persons.find(p => p.id === id)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 bg-black/50 flex items-center justify-center z-[1100]"
      @click.self="handleClose"
    >
      <div class="bg-theme-secondary p-6 w-full max-w-md border border-theme shadow-2xl">
        <h3 class="text-xl font-serif font-semibold text-theme-primary mb-6">Add Relationship</h3>

        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-theme-secondary mb-1">Person</label>
            <select
              v-model="person1Id"
              class="w-full px-4 py-2 border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            >
              <option :value="null">Select a person...</option>
              <option v-for="p in persons" :key="p.id" :value="p.id">
                {{ getDisplayName(p) }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-sm font-medium text-theme-secondary mb-1">
              is the
            </label>
            <select
              v-model="relationshipType"
              class="w-full px-4 py-2 border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            >
              <option v-for="type in relationshipTypes" :key="type" :value="type">
                {{ relationshipLabels[type] }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-sm font-medium text-theme-secondary mb-1">of</label>
            <select
              v-model="person2Id"
              class="w-full px-4 py-2 border border-theme bg-theme-tertiary text-theme-primary focus:outline-none focus:border-theme-strong"
            >
              <option :value="null">Select a person...</option>
              <option
                v-for="p in persons"
                :key="p.id"
                :value="p.id"
                :disabled="p.id === person1Id"
              >
                {{ getDisplayName(p) }}
              </option>
            </select>
          </div>

          <div v-if="person1Id && person2Id" class="p-3 bg-theme-tertiary text-sm text-theme-secondary">
            <strong>{{ getDisplayName(getPerson(person1Id)!) }}</strong>
            is the <strong>{{ relationshipLabels[relationshipType] }}</strong>
            of <strong>{{ getDisplayName(getPerson(person2Id)!) }}</strong>
          </div>
        </div>

        <div class="flex gap-4 mt-6">
          <button
            @click="handleAdd"
            :disabled="!person1Id || !person2Id || person1Id === person2Id"
            class="flex-1 py-2 bg-[var(--accent-bg)] text-[var(--accent-text)] hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Add Relationship
          </button>
          <button
            @click="handleClose"
            class="px-6 py-2 border border-theme text-theme-secondary hover:border-theme-strong transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
