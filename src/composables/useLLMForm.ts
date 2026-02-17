/**
 * Vue Composable for LLM-Enhanced Forms
 * Provides reactive state and methods for form enhancement
 */

import { ref, computed, type Ref } from 'vue'
import type {
  LLMProvider,
  FormEnhancementConfig,
  FormContext,
  EnhancementResult
} from '../types/llm'
import { llmService, getFormConfig, getAllFormConfigs } from '../services/llm'

/**
 * State for a single field enhancement
 */
export interface FieldEnhancementState {
  isLoading: boolean
  streamingContent: string
  error: string | null
  lastResult: EnhancementResult | null
}

/**
 * Options for the composable
 */
export interface UseLLMFormOptions {
  configId: string                    // Form config to use
  autoSave?: boolean                  // Auto-update form values on enhancement
  streamingEnabled?: boolean          // Use streaming by default
}

/**
 * Return type of the composable
 */
export interface UseLLMFormReturn {
  // State
  isConfigured: Ref<boolean>
  isReady: Ref<boolean>
  config: Ref<FormEnhancementConfig | null>
  fieldStates: Ref<Map<string, FieldEnhancementState>>

  // Methods
  enhanceField: (fieldName: string, context: FormContext, userPrompt?: string) => Promise<string>
  enhanceFieldStreaming: (
    fieldName: string,
    context: FormContext,
    onUpdate: (content: string) => void,
    userPrompt?: string
  ) => Promise<string>
  cancelEnhancement: (fieldName: string) => void
  clearFieldState: (fieldName: string) => void
  getFieldState: (fieldName: string) => FieldEnhancementState

  // Configuration
  setApiKey: (provider: LLMProvider, key: string) => void
  hasApiKey: (provider: LLMProvider) => boolean
  getApiKeyMasked: (provider: LLMProvider) => string | null
}

/**
 * Create initial field state
 */
function createFieldState(): FieldEnhancementState {
  return {
    isLoading: false,
    streamingContent: '',
    error: null,
    lastResult: null
  }
}

/**
 * Main composable for LLM-enhanced forms
 */
export function useLLMForm(options: UseLLMFormOptions): UseLLMFormReturn {
  const { configId } = options

  // Load form config
  const config = ref<FormEnhancementConfig | null>(getFormConfig(configId) || null)

  // Track enhancement state per field
  const fieldStates = ref<Map<string, FieldEnhancementState>>(new Map())

  // Abort controllers for cancellation
  const abortControllers = new Map<string, AbortController>()

  // Check if the configured provider has an API key
  const isConfigured = computed(() => {
    if (!config.value) return false
    return llmService.hasApiKey(config.value.provider)
  })

  // Check if ready to make requests
  const isReady = computed(() => {
    if (!config.value) return false
    return llmService.isProviderReady(config.value.provider)
  })

  /**
   * Get or create field state
   */
  function getFieldState(fieldName: string): FieldEnhancementState {
    let state = fieldStates.value.get(fieldName)
    if (!state) {
      state = createFieldState()
      fieldStates.value.set(fieldName, state)
    }
    return state
  }

  /**
   * Update field state
   */
  function updateFieldState(fieldName: string, updates: Partial<FieldEnhancementState>): void {
    const state = getFieldState(fieldName)
    Object.assign(state, updates)
    // Trigger reactivity
    fieldStates.value = new Map(fieldStates.value)
  }

  /**
   * Clear field state
   */
  function clearFieldState(fieldName: string): void {
    fieldStates.value.delete(fieldName)
    fieldStates.value = new Map(fieldStates.value)
  }

  /**
   * Cancel ongoing enhancement for a field
   */
  function cancelEnhancement(fieldName: string): void {
    const controller = abortControllers.get(fieldName)
    if (controller) {
      controller.abort()
      abortControllers.delete(fieldName)
    }
    updateFieldState(fieldName, {
      isLoading: false,
      error: 'Cancelled'
    })
  }

  /**
   * Enhance a field (non-streaming)
   */
  async function enhanceField(
    fieldName: string,
    context: FormContext,
    userPrompt?: string
  ): Promise<string> {
    if (!config.value) {
      throw new Error('Form config not loaded')
    }

    // Cancel any existing enhancement for this field
    cancelEnhancement(fieldName)

    updateFieldState(fieldName, {
      isLoading: true,
      error: null,
      streamingContent: ''
    })

    try {
      const result = await llmService.enhanceField({
        configId,
        fieldName,
        context,
        userPrompt
      })

      updateFieldState(fieldName, {
        isLoading: false,
        lastResult: result
      })

      return result.enhancedValue
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Enhancement failed'
      updateFieldState(fieldName, {
        isLoading: false,
        error: errorMessage
      })
      throw error
    }
  }

  /**
   * Enhance a field with streaming
   */
  async function enhanceFieldStreaming(
    fieldName: string,
    context: FormContext,
    onUpdate: (content: string) => void,
    userPrompt?: string
  ): Promise<string> {
    if (!config.value) {
      throw new Error('Form config not loaded')
    }

    // Cancel any existing enhancement for this field
    cancelEnhancement(fieldName)

    // Create abort controller
    const controller = new AbortController()
    abortControllers.set(fieldName, controller)

    updateFieldState(fieldName, {
      isLoading: true,
      error: null,
      streamingContent: ''
    })

    try {
      const result = await llmService.enhanceFieldStream(
        {
          configId,
          fieldName,
          context,
          userPrompt
        },
        (chunk, done) => {
          if (controller.signal.aborted) return

          const state = getFieldState(fieldName)
          const newContent = state.streamingContent + chunk
          updateFieldState(fieldName, {
            streamingContent: newContent
          })
          onUpdate(newContent)

          if (done) {
            updateFieldState(fieldName, {
              isLoading: false
            })
          }
        }
      )

      updateFieldState(fieldName, {
        isLoading: false,
        lastResult: result
      })

      abortControllers.delete(fieldName)
      return result.enhancedValue
    } catch (error) {
      if (controller.signal.aborted) {
        return '' // Cancelled, don't throw
      }

      const errorMessage = error instanceof Error ? error.message : 'Enhancement failed'
      updateFieldState(fieldName, {
        isLoading: false,
        error: errorMessage
      })
      abortControllers.delete(fieldName)
      throw error
    }
  }

  /**
   * Set API key for a provider
   */
  function setApiKey(provider: LLMProvider, key: string): void {
    llmService.setApiKey(provider, key)
  }

  /**
   * Check if provider has API key
   */
  function hasApiKey(provider: LLMProvider): boolean {
    return llmService.hasApiKey(provider)
  }

  /**
   * Get masked API key
   */
  function getApiKeyMasked(provider: LLMProvider): string | null {
    return llmService.getApiKeyMasked(provider)
  }

  return {
    // State
    isConfigured,
    isReady,
    config: config as Ref<FormEnhancementConfig | null>,
    fieldStates: fieldStates as Ref<Map<string, FieldEnhancementState>>,

    // Methods
    enhanceField,
    enhanceFieldStreaming,
    cancelEnhancement,
    clearFieldState,
    getFieldState,

    // Configuration
    setApiKey,
    hasApiKey,
    getApiKeyMasked
  }
}

/**
 * Simple composable for one-off enhancements
 * Use this when you just need to enhance a single field without form context
 */
export function useLLMEnhancement() {
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const result = ref<string>('')
  const streamingContent = ref('')

  /**
   * Generate a biography
   */
  async function generateBiography(
    personData: {
      firstName: string
      lastName: string
      nickname?: string
      gender?: string
      birthDate?: string
      deathDate?: string
      birthPlace?: string
      residenceLocation?: string
    },
    existingBio?: string,
    additionalInstructions?: string
  ): Promise<string> {
    isLoading.value = true
    error.value = null
    result.value = ''

    try {
      const bio = await llmService.generateBiography(
        personData,
        existingBio,
        additionalInstructions
      )
      result.value = bio
      return bio
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to generate biography'
      throw e
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Polish an anecdote
   */
  async function polishAnecdote(
    content: string,
    personName?: string,
    source?: string,
    date?: string
  ): Promise<string> {
    isLoading.value = true
    error.value = null
    result.value = ''

    try {
      const polished = await llmService.polishAnecdote(content, personName, source, date)
      result.value = polished
      return polished
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to polish anecdote'
      throw e
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Check if provider is configured
   */
  function isProviderConfigured(provider: LLMProvider = 'xai'): boolean {
    return llmService.hasApiKey(provider)
  }

  /**
   * Set API key
   */
  function setApiKey(provider: LLMProvider, key: string): void {
    llmService.setApiKey(provider, key)
  }

  return {
    // State
    isLoading,
    error,
    result,
    streamingContent,

    // Methods
    generateBiography,
    polishAnecdote,
    isProviderConfigured,
    setApiKey
  }
}

/**
 * Composable for managing LLM settings
 */
export function useLLMSettings() {
  const providers: LLMProvider[] = ['xai', 'openai', 'anthropic']

  /**
   * Get all available form configs
   */
  function getFormConfigs(): FormEnhancementConfig[] {
    return getAllFormConfigs()
  }

  /**
   * Get available models for a provider
   */
  function getModels(provider: LLMProvider): string[] {
    return llmService.getAvailableModels(provider)
  }

  /**
   * Check which providers are configured
   */
  function getConfiguredProviders(): LLMProvider[] {
    return providers.filter(p => llmService.hasApiKey(p))
  }

  /**
   * Set API key for provider
   */
  function setApiKey(provider: LLMProvider, key: string): void {
    llmService.setApiKey(provider, key)
  }

  /**
   * Remove API key for provider
   */
  function removeApiKey(provider: LLMProvider): void {
    llmService.removeApiKey(provider)
  }

  /**
   * Get masked API key
   */
  function getApiKeyMasked(provider: LLMProvider): string | null {
    return llmService.getApiKeyMasked(provider)
  }

  /**
   * Check if provider is ready
   */
  function isProviderReady(provider: LLMProvider): boolean {
    return llmService.isProviderReady(provider)
  }

  return {
    providers,
    getFormConfigs,
    getModels,
    getConfiguredProviders,
    setApiKey,
    removeApiKey,
    getApiKeyMasked,
    isProviderReady
  }
}
