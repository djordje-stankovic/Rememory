/**
 * Composable for quick name entry with LLM-powered parsing and autocorrect
 */

import { ref, computed } from 'vue'
import { llmService } from '../services/llm'

export interface ParsedName {
  firstName: string
  lastName: string
  gender: 'male' | 'female' | null
  firstNameNeedsReview: boolean
  lastNameNeedsReview: boolean
  genderNeedsReview: boolean
}

// Simple parse without LLM - for immediate display
export function parseNameSimple(fullName: string): ParsedName {
  const parts = fullName.trim().split(/\s+/)
  if (parts.length >= 2) {
    const firstName = parts.slice(0, -1).join(' ')
    const lastName = parts[parts.length - 1]
    // Simple gender inference: Serbian names ending in 'a' are likely female
    const inferredGender = firstName.toLowerCase().endsWith('a') ? 'female' : 'male'
    return {
      firstName: firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase(),
      lastName: lastName.charAt(0).toUpperCase() + lastName.slice(1).toLowerCase(),
      gender: inferredGender as 'male' | 'female',
      firstNameNeedsReview: true,
      lastNameNeedsReview: true,
      genderNeedsReview: true
    }
  }
  // Single word - use as firstName
  return {
    firstName: fullName.trim(),
    lastName: '',
    gender: null,
    firstNameNeedsReview: true,
    lastNameNeedsReview: true,
    genderNeedsReview: true
  }
}

export function useNameAutocorrect() {
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const lastResult = ref<ParsedName | null>(null)

  const isConfigured = computed(() => llmService.hasApiKey('xai'))

  /**
   * Parse and autocorrect a full name input
   */
  async function parseFullName(
    fullName: string,
    gender?: 'male' | 'female'
  ): Promise<ParsedName | null> {
    if (!fullName.trim()) {
      return null
    }

    console.log('[NameAutocorrect] Parsing:', fullName, gender ? `(${gender})` : '')
    isLoading.value = true
    error.value = null

    try {
      const result = await llmService.enhanceField({
        configId: 'name-autocorrect',
        fieldName: 'fullName',
        context: {
          fullName: fullName.trim(),
          gender
        }
      })

      console.log('[NameAutocorrect] Raw response:', result.enhancedValue)

      // Parse the JSON response
      const parsed = JSON.parse(result.enhancedValue) as ParsedName
      console.log('[NameAutocorrect] Parsed:', parsed)
      lastResult.value = parsed
      return parsed
    } catch (e) {
      console.error('[NameAutocorrect] Error:', e)
      error.value = e instanceof Error ? e.message : 'Failed to parse name'

      // Fallback: simple split on space
      const parts = fullName.trim().split(/\s+/)
      if (parts.length >= 2) {
        const firstName = parts.slice(0, -1).join(' ')
        // Simple gender inference: names ending in 'a' are likely female
        const inferredGender = firstName.toLowerCase().endsWith('a') ? 'female' : 'male'
        const fallback: ParsedName = {
          firstName,
          lastName: parts[parts.length - 1],
          gender: inferredGender as 'male' | 'female',
          firstNameNeedsReview: true,
          lastNameNeedsReview: true,
          genderNeedsReview: true
        }
        console.log('[NameAutocorrect] Using fallback:', fallback)
        lastResult.value = fallback
        return fallback
      }

      return null
    } finally {
      isLoading.value = false
    }
  }

  return {
    isLoading,
    error,
    lastResult,
    isConfigured,
    parseFullName
  }
}
