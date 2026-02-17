/**
 * Base LLM Provider Interface
 * All LLM providers must implement this interface
 */

import type {
  LLMProvider,
  LLMRequestConfig,
  LLMResponse,
  LLMStreamChunk,
  LLMError,
  ProviderConfig
} from '../../../types/llm'

/**
 * Abstract base class for LLM providers
 * Provides common functionality and defines the interface
 */
export abstract class BaseLLMProvider {
  protected config: ProviderConfig
  protected providerName: LLMProvider

  constructor(providerName: LLMProvider, config: ProviderConfig) {
    this.providerName = providerName
    this.config = config
  }

  /**
   * Get the provider name
   */
  getProviderName(): LLMProvider {
    return this.providerName
  }

  /**
   * Check if provider is configured (has API key)
   */
  isConfigured(): boolean {
    return !!this.config.apiKey && this.config.apiKey.trim().length > 0
  }

  /**
   * Update provider configuration
   */
  updateConfig(config: Partial<ProviderConfig>): void {
    this.config = { ...this.config, ...config }
  }

  /**
   * Get available models for this provider
   */
  abstract getAvailableModels(): string[]

  /**
   * Validate that a model is available
   */
  abstract isValidModel(model: string): boolean

  /**
   * Make a completion request (non-streaming)
   */
  abstract complete(config: LLMRequestConfig): Promise<LLMResponse>

  /**
   * Make a streaming completion request
   * Returns an async generator that yields chunks
   */
  abstract stream(config: LLMRequestConfig): AsyncGenerator<LLMStreamChunk, void, unknown>

  /**
   * Create a standardized error object
   */
  protected createError(
    type: LLMError['type'],
    message: string,
    statusCode?: number
  ): LLMError {
    const retryableTypes: LLMError['type'][] = ['rate_limit', 'network_error', 'timeout']
    return {
      type,
      message,
      provider: this.providerName,
      statusCode,
      retryable: retryableTypes.includes(type)
    }
  }

  /**
   * Parse error from API response
   */
  protected abstract parseApiError(response: Response, body?: unknown): LLMError
}

/**
 * Provider factory type
 */
export type ProviderFactory = (config: ProviderConfig) => BaseLLMProvider
