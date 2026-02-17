/**
 * LLM Types and Interfaces
 * Defines the type system for LLM-enhanced form filling
 */

// Supported LLM providers
export type LLMProvider = 'xai' | 'openai' | 'anthropic'

// Model identifiers by provider
export interface LLMModels {
  xai: 'grok-3' | 'grok-3-fast' | 'grok-2' | 'grok-2-vision'
  openai: 'gpt-4o' | 'gpt-4o-mini' | 'gpt-4-turbo'
  anthropic: 'claude-sonnet-4-20250514' | 'claude-3-5-haiku-20241022'
}

// Generic model type
export type LLMModel = LLMModels[LLMProvider]

// Message roles for chat-based APIs
export type MessageRole = 'system' | 'user' | 'assistant'

// Chat message structure
export interface ChatMessage {
  role: MessageRole
  content: string
}

// LLM request configuration
export interface LLMRequestConfig {
  provider: LLMProvider
  model: string
  messages: ChatMessage[]
  temperature?: number      // 0-2, default varies by provider
  maxTokens?: number        // Max response tokens
  stream?: boolean          // Enable streaming
  topP?: number            // Nucleus sampling
  frequencyPenalty?: number // Reduce repetition
  presencePenalty?: number  // Encourage new topics
}

// Streaming chunk from LLM
export interface LLMStreamChunk {
  content: string           // Incremental text
  done: boolean             // Is stream complete
  finishReason?: string     // Why generation stopped
}

// Complete LLM response
export interface LLMResponse {
  content: string           // Full response text
  model: string             // Model used
  provider: LLMProvider     // Provider used
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
  finishReason?: string
}

// Provider-specific API configuration
export interface ProviderConfig {
  apiKey: string
  baseUrl?: string          // Override API endpoint
  organizationId?: string   // For OpenAI org accounts
  timeout?: number          // Request timeout ms
}

// Error types for LLM operations
export type LLMErrorType =
  | 'api_error'             // API returned error
  | 'network_error'         // Network/connection issue
  | 'rate_limit'            // Rate limited
  | 'invalid_key'           // API key invalid
  | 'model_not_found'       // Model doesn't exist
  | 'context_length'        // Too many tokens
  | 'content_filter'        // Content blocked
  | 'timeout'               // Request timed out
  | 'unknown'               // Unknown error

// LLM error structure
export interface LLMError {
  type: LLMErrorType
  message: string
  provider: LLMProvider
  statusCode?: number
  retryable: boolean
}

// ============================================
// Form Enhancement Types
// ============================================

// Field types that can be enhanced by LLM
export type EnhanceableFieldType =
  | 'text'                  // Single line text
  | 'textarea'              // Multi-line text
  | 'biography'             // Rich biography content
  | 'anecdote'              // Story/memory
  | 'description'           // General description
  | 'summary'               // Summarized content

// Configuration for an enhanceable form field
export interface EnhanceableField {
  name: string              // Field name in form
  type: EnhanceableFieldType
  label: string             // Display label
  prompt: string            // LLM prompt template (use {{fieldName}} for variables)
  contextFields?: string[]  // Other form fields to include as context
  maxLength?: number        // Max characters for response
  required?: boolean        // Is this field required
}

// Form enhancement configuration
export interface FormEnhancementConfig {
  id: string                // Unique form config ID
  name: string              // Display name
  description: string       // What this form does
  provider: LLMProvider     // Default provider
  model: string             // Default model
  systemPrompt: string      // System prompt for all fields
  fields: EnhanceableField[]
  temperature?: number      // Default temperature
  maxTokens?: number        // Default max tokens
}

// Context passed to form enhancement
export interface FormContext {
  [fieldName: string]: string | number | boolean | undefined
}

// Enhancement request
export interface EnhancementRequest {
  configId: string          // Form config to use
  fieldName: string         // Field to enhance
  context: FormContext      // Current form values
  userPrompt?: string       // Additional user instructions
}

// Enhancement result
export interface EnhancementResult {
  fieldName: string
  originalValue?: string
  enhancedValue: string
  tokensUsed?: number
}

// Streaming enhancement callback
export type EnhancementStreamCallback = (chunk: string, done: boolean) => void

// ============================================
// Settings/Storage Types
// ============================================

// Stored LLM settings (API keys stored separately/securely)
export interface LLMSettings {
  defaultProvider: LLMProvider
  defaultModel: string
  temperature: number
  enabledProviders: LLMProvider[]
}

// Default settings
export const defaultLLMSettings: LLMSettings = {
  defaultProvider: 'xai',
  defaultModel: 'grok-3-fast',
  temperature: 0.7,
  enabledProviders: ['xai']
}
