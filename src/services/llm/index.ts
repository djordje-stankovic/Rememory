/**
 * LLM Service
 * Main service for LLM-enhanced form filling and content generation
 */

import type {
  LLMProvider,
  LLMRequestConfig,
  LLMResponse,
  LLMStreamChunk,
  LLMError,
  ProviderConfig,
  FormContext,
  EnhancementRequest,
  EnhancementResult,
  EnhancementStreamCallback,
  ChatMessage
} from '../../types/llm'
import { BaseLLMProvider } from './providers/base'
import { createXAIProvider } from './providers/xai'
import { getFormConfig } from './formConfigs'

// Re-export form configs
export * from './formConfigs'

// Storage key for API keys (in localStorage - consider more secure storage for production)
const API_KEYS_STORAGE_KEY = 'llm_api_keys'

/**
 * LLM Service - Singleton
 * Manages providers and handles form enhancement requests
 */
class LLMService {
  private providers: Map<LLMProvider, BaseLLMProvider> = new Map()
  private apiKeys: Map<LLMProvider, string> = new Map()

  constructor() {
    this.loadApiKeys()
    this.loadEnvKeys()
  }

  /**
   * Load API keys from Vite environment variables
   * These take precedence over localStorage
   */
  private loadEnvKeys(): void {
    // Check for VITE_XAI_API_KEY
    const xaiKey = import.meta.env.VITE_XAI_API_KEY
    if (xaiKey) {
      this.apiKeys.set('xai', xaiKey)
      console.log('[LLM] Loaded xAI API key from env:', xaiKey.slice(0, 8) + '...')
    } else {
      console.log('[LLM] No VITE_XAI_API_KEY found in env')
    }

    // Add more providers as needed:
    // const openaiKey = import.meta.env.VITE_OPENAI_API_KEY
    // if (openaiKey) this.apiKeys.set('openai', openaiKey)
  }

  /**
   * Load API keys from storage
   */
  private loadApiKeys(): void {
    try {
      const stored = localStorage.getItem(API_KEYS_STORAGE_KEY)
      if (stored) {
        const keys = JSON.parse(stored) as Record<string, string>
        Object.entries(keys).forEach(([provider, key]) => {
          this.apiKeys.set(provider as LLMProvider, key)
        })
      }
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Save API keys to storage
   */
  private saveApiKeys(): void {
    try {
      const keys: Record<string, string> = {}
      this.apiKeys.forEach((key, provider) => {
        keys[provider] = key
      })
      localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(keys))
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Set API key for a provider
   */
  setApiKey(provider: LLMProvider, apiKey: string): void {
    this.apiKeys.set(provider, apiKey)
    this.saveApiKeys()

    // Clear existing provider instance to force re-creation with new key
    this.providers.delete(provider)
  }

  /**
   * Get API key for a provider (masked for display)
   */
  getApiKeyMasked(provider: LLMProvider): string | null {
    const key = this.apiKeys.get(provider)
    if (!key) return null
    if (key.length <= 8) return '****'
    return `${key.slice(0, 4)}...${key.slice(-4)}`
  }

  /**
   * Check if a provider has an API key configured
   */
  hasApiKey(provider: LLMProvider): boolean {
    const key = this.apiKeys.get(provider)
    return !!key && key.trim().length > 0
  }

  /**
   * Remove API key for a provider
   */
  removeApiKey(provider: LLMProvider): void {
    this.apiKeys.delete(provider)
    this.providers.delete(provider)
    this.saveApiKeys()
  }

  /**
   * Get or create a provider instance
   */
  private getProvider(provider: LLMProvider): BaseLLMProvider {
    let instance = this.providers.get(provider)

    if (!instance) {
      const apiKey = this.apiKeys.get(provider) || ''
      const config: ProviderConfig = { apiKey }

      switch (provider) {
        case 'xai':
          instance = createXAIProvider(config)
          break
        // Add more providers here:
        // case 'openai':
        //   instance = createOpenAIProvider(config)
        //   break
        // case 'anthropic':
        //   instance = createAnthropicProvider(config)
        //   break
        default:
          throw new Error(`Unsupported provider: ${provider}`)
      }

      this.providers.set(provider, instance)
    }

    return instance
  }

  /**
   * Get available models for a provider
   */
  getAvailableModels(provider: LLMProvider): string[] {
    return this.getProvider(provider).getAvailableModels()
  }

  /**
   * Check if provider is ready (has valid API key)
   */
  isProviderReady(provider: LLMProvider): boolean {
    return this.hasApiKey(provider) && this.getProvider(provider).isConfigured()
  }

  /**
   * Make a raw completion request
   */
  async complete(config: LLMRequestConfig): Promise<LLMResponse> {
    console.log('[LLM] Request:', {
      provider: config.provider,
      model: config.model,
      messages: config.messages,
      temperature: config.temperature
    })

    const provider = this.getProvider(config.provider)
    try {
      const response = await provider.complete(config)
      console.log('[LLM] Response:', {
        content: response.content.slice(0, 200) + (response.content.length > 200 ? '...' : ''),
        usage: response.usage
      })
      return response
    } catch (error) {
      console.error('[LLM] Error:', error)
      throw error
    }
  }

  /**
   * Make a streaming completion request
   */
  stream(config: LLMRequestConfig): AsyncGenerator<LLMStreamChunk, void, unknown> {
    const provider = this.getProvider(config.provider)
    return provider.stream(config)
  }

  /**
   * Process a template with context values
   * Supports {{fieldName}} and {{#fieldName}}...{{/fieldName}} for conditionals
   */
  private processTemplate(template: string, context: FormContext): string {
    let result = template

    // Process conditionals {{#field}}...{{/field}}
    const conditionalRegex = /\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g
    result = result.replace(conditionalRegex, (_, field, content) => {
      const value = context[field]
      if (value !== undefined && value !== null && value !== '') {
        // Process the content inside the conditional
        return this.processTemplate(content, context)
      }
      return ''
    })

    // Process simple substitutions {{field}}
    const simpleRegex = /\{\{(\w+)\}\}/g
    result = result.replace(simpleRegex, (_, field) => {
      const value = context[field]
      if (value !== undefined && value !== null) {
        return String(value)
      }
      return ''
    })

    // Clean up extra whitespace
    result = result.replace(/\n{3,}/g, '\n\n').trim()

    return result
  }

  /**
   * Build messages for a form enhancement request
   */
  private buildMessages(
    systemPrompt: string,
    fieldPrompt: string,
    context: FormContext,
    userPrompt?: string
  ): ChatMessage[] {
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt }
    ]

    // Process the field prompt with context
    let processedPrompt = this.processTemplate(fieldPrompt, context)

    // Add user's additional instructions if provided
    if (userPrompt?.trim()) {
      processedPrompt += `\n\nAdditional instructions: ${userPrompt.trim()}`
    }

    messages.push({ role: 'user', content: processedPrompt })

    return messages
  }

  /**
   * Enhance a form field using LLM
   */
  async enhanceField(request: EnhancementRequest): Promise<EnhancementResult> {
    const config = getFormConfig(request.configId)
    if (!config) {
      throw new Error(`Form config not found: ${request.configId}`)
    }

    const field = config.fields.find(f => f.name === request.fieldName)
    if (!field) {
      throw new Error(`Field not found: ${request.fieldName}`)
    }

    // Build context including current field value
    const context: FormContext = {
      ...request.context,
      existingBio: request.context[request.fieldName] as string,
      existingDescription: request.context[request.fieldName] as string,
    }

    const messages = this.buildMessages(
      config.systemPrompt,
      field.prompt,
      context,
      request.userPrompt
    )

    const response = await this.complete({
      provider: config.provider,
      model: config.model,
      messages,
      temperature: config.temperature,
      maxTokens: field.maxLength ? Math.min(config.maxTokens || 1000, field.maxLength) : config.maxTokens
    })

    return {
      fieldName: request.fieldName,
      originalValue: request.context[request.fieldName] as string | undefined,
      enhancedValue: response.content.trim(),
      tokensUsed: response.usage?.totalTokens
    }
  }

  /**
   * Enhance a form field with streaming
   */
  async enhanceFieldStream(
    request: EnhancementRequest,
    onChunk: EnhancementStreamCallback
  ): Promise<EnhancementResult> {
    const config = getFormConfig(request.configId)
    if (!config) {
      throw new Error(`Form config not found: ${request.configId}`)
    }

    const field = config.fields.find(f => f.name === request.fieldName)
    if (!field) {
      throw new Error(`Field not found: ${request.fieldName}`)
    }

    // Build context
    const context: FormContext = {
      ...request.context,
      existingBio: request.context[request.fieldName] as string,
      existingDescription: request.context[request.fieldName] as string,
    }

    const messages = this.buildMessages(
      config.systemPrompt,
      field.prompt,
      context,
      request.userPrompt
    )

    const generator = this.stream({
      provider: config.provider,
      model: config.model,
      messages,
      temperature: config.temperature,
      maxTokens: field.maxLength ? Math.min(config.maxTokens || 1000, field.maxLength) : config.maxTokens,
      stream: true
    })

    let fullContent = ''

    for await (const chunk of generator) {
      fullContent += chunk.content
      onChunk(chunk.content, chunk.done)
    }

    return {
      fieldName: request.fieldName,
      originalValue: request.context[request.fieldName] as string | undefined,
      enhancedValue: fullContent.trim()
    }
  }

  /**
   * Quick helper: Generate a biography
   */
  async generateBiography(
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
    const result = await this.enhanceField({
      configId: 'person-biography',
      fieldName: 'bio',
      context: {
        ...personData,
        bio: existingBio
      },
      userPrompt: additionalInstructions
    })
    return result.enhancedValue
  }

  /**
   * Quick helper: Polish an anecdote
   */
  async polishAnecdote(
    content: string,
    personName?: string,
    source?: string,
    date?: string
  ): Promise<string> {
    const result = await this.enhanceField({
      configId: 'anecdote',
      fieldName: 'content',
      context: {
        content,
        personName,
        source,
        date
      }
    })
    return result.enhancedValue
  }
}

// Export singleton instance
export const llmService = new LLMService()

// Export types for convenience
export type { LLMError, LLMResponse, EnhancementResult }
