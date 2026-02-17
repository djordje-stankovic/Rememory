/**
 * Form Enhancement Configurations
 * Define LLM-powered form configurations for different use cases
 */

import type { FormEnhancementConfig } from '../../types/llm'

/**
 * Person Biography Form Configuration
 * Helps write biographical content for family members
 */
export const personBiographyConfig: FormEnhancementConfig = {
  id: 'person-biography',
  name: 'Person Biography',
  description: 'Generate and enhance biographical content for family members',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',
  temperature: 0.7,
  maxTokens: 1000,
  systemPrompt: `You are a skilled biographical writer helping to document family history.
Write in a warm, respectful tone that captures the essence of a person's life.
Keep content factual based on provided information, but make it engaging and readable.
Use the person's name naturally throughout the text.
Avoid speculation about feelings or thoughts unless explicitly provided.
Write in third person.`,

  fields: [
    {
      name: 'bio',
      type: 'biography',
      label: 'Biography',
      contextFields: ['firstName', 'lastName', 'nickname', 'gender', 'birthDate', 'deathDate', 'birthPlace', 'residenceLocation'],
      maxLength: 2000,
      prompt: `Write a biographical paragraph for {{firstName}} {{lastName}}{{#nickname}} (known as "{{nickname}}"){{/nickname}}.

Known information:
{{#gender}}- Gender: {{gender}}{{/gender}}
{{#birthDate}}- Born: {{birthDate}}{{/birthDate}}
{{#birthPlace}}- Birth place: {{birthPlace}}{{/birthPlace}}
{{#deathDate}}- Died: {{deathDate}}{{/deathDate}}
{{#residenceLocation}}- Lived in: {{residenceLocation}}{{/residenceLocation}}

{{#existingBio}}Current biography to improve:
{{existingBio}}{{/existingBio}}

Write a warm, engaging biographical paragraph (2-4 sentences) that introduces this person to future generations. If death date is provided, write in past tense. Focus on what makes them memorable.`
    }
  ]
}

/**
 * Anecdote/Story Form Configuration
 * Helps write and polish family stories and memories
 */
export const anecdoteConfig: FormEnhancementConfig = {
  id: 'anecdote',
  name: 'Family Anecdote',
  description: 'Polish and enhance family stories and memories',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',
  temperature: 0.8,
  maxTokens: 800,
  systemPrompt: `You are helping preserve family memories by polishing anecdotes and stories.
Maintain the original voice and authenticity of the story.
Improve clarity and readability without changing the meaning.
Keep the emotional essence intact.
Do not add fictional details - only work with what's provided.`,

  fields: [
    {
      name: 'content',
      type: 'anecdote',
      label: 'Story',
      contextFields: ['personName', 'date', 'source'],
      maxLength: 1500,
      prompt: `Help polish this family anecdote{{#personName}} about {{personName}}{{/personName}}:

"{{content}}"

{{#source}}Source: {{source}}{{/source}}
{{#date}}Date/Period: {{date}}{{/date}}

Improve the writing while keeping the authentic voice and all original details. Make it engaging for future family members to read. Return only the improved anecdote text.`
    }
  ]
}

/**
 * Document Description Configuration
 * Helps describe and catalog family documents
 */
export const documentDescriptionConfig: FormEnhancementConfig = {
  id: 'document-description',
  name: 'Document Description',
  description: 'Generate descriptions for family documents',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',
  temperature: 0.5,
  maxTokens: 500,
  systemPrompt: `You are helping catalog and describe family documents and records.
Write clear, concise descriptions that help family members find and understand documents.
Include relevant historical context when appropriate.
Be factual and precise.`,

  fields: [
    {
      name: 'description',
      type: 'description',
      label: 'Description',
      contextFields: ['title', 'type', 'date', 'personNames'],
      maxLength: 500,
      prompt: `Write a brief catalog description for this family document:

Title: {{title}}
Type: {{type}}
{{#date}}Date: {{date}}{{/date}}
{{#personNames}}People mentioned: {{personNames}}{{/personNames}}
{{#existingDescription}}Current description: {{existingDescription}}{{/existingDescription}}

Write a clear 1-2 sentence description that explains what this document is and its significance for family research.`
    }
  ]
}

/**
 * Photo Description Configuration
 * Helps describe photos for accessibility and searchability
 */
export const photoDescriptionConfig: FormEnhancementConfig = {
  id: 'photo-description',
  name: 'Photo Description',
  description: 'Generate descriptions for family photos',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',
  temperature: 0.6,
  maxTokens: 400,
  systemPrompt: `You are helping describe family photos for documentation and accessibility.
Write descriptions that capture the essence of the photo.
Include observable details about setting, clothing, and mood.
Be respectful and warm in tone.`,

  fields: [
    {
      name: 'description',
      type: 'description',
      label: 'Description',
      contextFields: ['location', 'dateTaken', 'taggedPeople'],
      maxLength: 500,
      prompt: `Write a description for this family photo:

{{#location}}Location: {{location}}{{/location}}
{{#dateTaken}}Date: {{dateTaken}}{{/dateTaken}}
{{#taggedPeople}}People in photo: {{taggedPeople}}{{/taggedPeople}}
{{#existingDescription}}Current description: {{existingDescription}}{{/existingDescription}}
{{#userNotes}}Additional notes: {{userNotes}}{{/userNotes}}

Write a warm, descriptive caption (1-2 sentences) that captures this moment for future generations.`
    }
  ]
}

/**
 * Family History Summary Configuration
 * Helps write summaries of family history
 */
export const familyHistoryConfig: FormEnhancementConfig = {
  id: 'family-history',
  name: 'Family History',
  description: 'Generate family history summaries',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',  // Use more capable model for complex summaries
  temperature: 0.7,
  maxTokens: 1500,
  systemPrompt: `You are a family historian helping document and preserve family heritage.
Write engaging narratives that connect generations.
Respect cultural and regional traditions.
Focus on verified facts while making the history accessible and interesting.`,

  fields: [
    {
      name: 'description',
      type: 'biography',
      label: 'Family History',
      contextFields: ['familyName', 'birthPlace', 'founderName', 'knownGenerations'],
      maxLength: 2000,
      prompt: `Write a brief family history for the {{familyName}} family:

{{#birthPlace}}Origin: {{birthPlace}}{{/birthPlace}}
{{#founderName}}Earliest known ancestor: {{founderName}}{{/founderName}}
{{#knownGenerations}}Generations documented: {{knownGenerations}}{{/knownGenerations}}
{{#existingDescription}}Current description: {{existingDescription}}{{/existingDescription}}
{{#additionalNotes}}Additional information: {{additionalNotes}}{{/additionalNotes}}

Write an engaging 2-3 paragraph family history that introduces this family line. Include geographic origins and any known historical context.`
    }
  ]
}

/**
 * Name Autocorrect Configuration (Serbian)
 * Parses full names, corrects Serbian spelling, and infers gender
 */
export const nameAutocorrectConfig: FormEnhancementConfig = {
  id: 'name-autocorrect',
  name: 'Name Autocorrect',
  description: 'Parse and correct Serbian names with gender inference',
  provider: 'xai',
  model: 'grok-4-1-fast-non-reasoning',
  temperature: 0.1,
  maxTokens: 250,
  systemPrompt: `You parse Serbian names, fix diacritics, infer gender, and flag uncertain fields. Return ONLY JSON.`,

  fields: [
    {
      name: 'fullName',
      type: 'text',
      label: 'Full Name',
      contextFields: [],
      maxLength: 250,
      prompt: `Parse this Serbian name, add correct diacritics, infer gender, and flag anything uncertain:

Input: "{{fullName}}"

Diacritic fixes: Zeljko→Željko, Djordje→Đorđe, Milos→Miloš, Nikolic→Nikolić, Petrovic→Petrović

Gender rules:
- Male: ends in consonants or -o, -e (Marko, Nikola, Petar, Miloš)
- Female: ends in -a (Marija, Ana, Jovana, Milica)

Mark field as "needs review" if:
- Name doesn't look Serbian or is ambiguous
- Can't confidently determine gender
- Spelling seems unusual/foreign
- Only one word provided (unclear first/last)

Return ONLY:
{"firstName":"...","lastName":"...","gender":"male|female|null","firstNameNeedsReview":false,"lastNameNeedsReview":false,"genderNeedsReview":false}`
    }
  ]
}

/**
 * Registry of all form configurations
 */
export const formConfigs: Record<string, FormEnhancementConfig> = {
  'person-biography': personBiographyConfig,
  'anecdote': anecdoteConfig,
  'document-description': documentDescriptionConfig,
  'photo-description': photoDescriptionConfig,
  'family-history': familyHistoryConfig,
  'name-autocorrect': nameAutocorrectConfig,
}

/**
 * Get a form configuration by ID
 */
export function getFormConfig(configId: string): FormEnhancementConfig | undefined {
  return formConfigs[configId]
}

/**
 * Get all available form configurations
 */
export function getAllFormConfigs(): FormEnhancementConfig[] {
  return Object.values(formConfigs)
}
