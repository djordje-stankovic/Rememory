/**
 * xAI (Grok) Provider Implementation
 * Uses xAI's OpenAI-compatible API
 *
 * API Reference: https://docs.x.ai/api
 */

import type {
  LLMRequestConfig,
  LLMResponse,
  LLMStreamChunk,
  LLMError,
  ProviderConfig
} from '../../../types/llm'
import { BaseLLMProvider } from './base'

// xAI API endpoint
const XAI_API_BASE = 'https://api.x.ai/v1'

// Available xAI models
const XAI_MODELS = [
  'grok-3',           // Most capable
  'grok-3-fast',      // Faster, still very capable
  'grok-2',           // Previous generation
  'grok-2-vision',    // Vision capabilities
] as const

// OpenAI-compatible request format
interface XAIRequest {
  model: string
  messages: Array<{
    role: 'system' | 'user' | 'assistant'
    content: string
  }>
  temperature?: number
  max_tokens?: number
  top_p?: number
  frequency_penalty?: number
  presence_penalty?: number
  stream?: boolean
}

// OpenAI-compatible response format
interface XAIResponse {
  id: string
  object: string
  created: number
  model: string
  choices: Array<{
    index: number
    message: {
      role: string
      content: string
    }
    finish_reason: string
  }>
  usage?: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
}

// Streaming response chunk
interface XAIStreamChunk {
  id: string
  object: string
  created: number
  model: string
  choices: Array<{
    index: number
    delta: {
      role?: string
      content?: string
    }
    finish_reason: string | null
  }>
}

/**
 * xAI Provider Implementation
 */
export class XAIProvider extends BaseLLMProvider {
  constructor(config: ProviderConfig) {
    super('xai', {
      ...config,
      baseUrl: config.baseUrl || XAI_API_BASE
    })
  }

  /**
   * Get available models
   */
  getAvailableModels(): string[] {
    return [...XAI_MODELS]
  }

  /**
   * Validate model name
   */
  isValidModel(model: string): boolean {
    return XAI_MODELS.includes(model as typeof XAI_MODELS[number])
  }

  /**
   * Make a completion request (non-streaming)
   */
  async complete(config: LLMRequestConfig): Promise<LLMResponse> {
    if (!this.isConfigured()) {
      throw this.createError('invalid_key', 'xAI API key is not configured')
    }

    const requestBody: XAIRequest = {
      model: config.model,
      messages: config.messages.map(m => ({
        role: m.role,
        content: m.content
      })),
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      top_p: config.topP,
      frequency_penalty: config.frequencyPenalty,
      presence_penalty: config.presencePenalty,
      stream: false
    }

    try {
      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify(requestBody),
        signal: this.config.timeout
          ? AbortSignal.timeout(this.config.timeout)
          : undefined
      })

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null)
        throw this.parseApiError(response, errorBody)
      }

      const data: XAIResponse = await response.json()

      return {
        content: data.choices[0]?.message?.content || '',
        model: data.model,
        provider: 'xai',
        usage: data.usage ? {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens
        } : undefined,
        finishReason: data.choices[0]?.finish_reason
      }
    } catch (error) {
      if (error instanceof Error && 'type' in error) {
        throw error // Already an LLMError
      }
      if (error instanceof Error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
          throw this.createError('timeout', 'Request timed out')
        }
        throw this.createError('network_error', error.message)
      }
      throw this.createError('unknown', 'An unknown error occurred')
    }
  }

  /**
   * Make a streaming completion request
   */
  async *stream(config: LLMRequestConfig): AsyncGenerator<LLMStreamChunk, void, unknown> {
    if (!this.isConfigured()) {
      throw this.createError('invalid_key', 'xAI API key is not configured')
    }

    const requestBody: XAIRequest = {
      model: config.model,
      messages: config.messages.map(m => ({
        role: m.role,
        content: m.content
      })),
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      top_p: config.topP,
      frequency_penalty: config.frequencyPenalty,
      presence_penalty: config.presencePenalty,
      stream: true
    }

    try {
      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify(requestBody)
      })

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null)
        throw this.parseApiError(response, errorBody)
      }

      if (!response.body) {
        throw this.createError('api_error', 'No response body for streaming')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()

        if (done) {
          yield { content: '', done: true, finishReason: 'stop' }
          break
        }

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || trimmed === 'data: [DONE]') {
            continue
          }

          if (trimmed.startsWith('data: ')) {
            try {
              const json = trimmed.slice(6)
              const chunk: XAIStreamChunk = JSON.parse(json)
              const content = chunk.choices[0]?.delta?.content || ''
              const finishReason = chunk.choices[0]?.finish_reason

              if (content || finishReason) {
                yield {
                  content,
                  done: !!finishReason,
                  finishReason: finishReason || undefined
                }
              }
            } catch {
              // Skip malformed JSON
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof Error && 'type' in error) {
        throw error // Already an LLMError
      }
      if (error instanceof Error) {
        throw this.createError('network_error', error.message)
      }
      throw this.createError('unknown', 'An unknown error occurred during streaming')
    }
  }

  /**
   * Parse API error response
   */
  protected parseApiError(response: Response, body?: unknown): LLMError {
    const status = response.status
    const errorBody = body as { error?: { message?: string; type?: string } } | null

    const message = errorBody?.error?.message || response.statusText || 'Unknown error'
    const errorType = errorBody?.error?.type

    // Map HTTP status to error type
    if (status === 401 || status === 403) {
      return this.createError('invalid_key', message, status)
    }
    if (status === 429) {
      return this.createError('rate_limit', message, status)
    }
    if (status === 404) {
      return this.createError('model_not_found', message, status)
    }
    if (status === 400 && errorType === 'invalid_request_error') {
      if (message.toLowerCase().includes('context') || message.toLowerCase().includes('token')) {
        return this.createError('context_length', message, status)
      }
    }
    if (status >= 500) {
      return this.createError('api_error', `xAI server error: ${message}`, status)
    }

    return this.createError('api_error', message, status)
  }
}

/**
 * Factory function
 */
export function createXAIProvider(config: ProviderConfig): XAIProvider {
  return new XAIProvider(config)
}
