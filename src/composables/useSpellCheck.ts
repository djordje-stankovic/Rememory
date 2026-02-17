import { ref } from 'vue'

export interface SpellIssue {
  word: string
  index: number
  suggestions: string[]
}

// Singleton state
const spellChecker = ref<any>(null)
const isLoading = ref(false)
const isReady = ref(false)
const loadError = ref<string | null>(null)

// Word tokenizer: splits text into word tokens with their positions
function tokenize(text: string): { word: string; index: number }[] {
  const tokens: { word: string; index: number }[] = []
  // Match sequences of word characters including Serbian diacritics and hyphens
  const regex = /[a-zA-ZàáâãäåæçèéêëìíîïðñòóôõöùúûüýþÿšđčćžŠĐČĆŽ]+(?:-[a-zA-ZàáâãäåæçèéêëìíîïðñòóôõöùúûüýþÿšđčćžŠĐČĆŽ]+)*/g
  let match
  while ((match = regex.exec(text)) !== null) {
    tokens.push({ word: match[0], index: match.index })
  }
  return tokens
}

export function useSpellCheck() {

  async function init(): Promise<boolean> {
    if (isReady.value) return true
    if (isLoading.value) {
      // Wait for existing load to finish
      return new Promise((resolve) => {
        const interval = setInterval(() => {
          if (!isLoading.value) {
            clearInterval(interval)
            resolve(isReady.value)
          }
        }, 100)
      })
    }

    isLoading.value = true
    loadError.value = null

    try {
      // Dynamic import nspell (CJS module, Vite handles the conversion)
      const nspellModule = await import('nspell')
      const NSpell = nspellModule.default || nspellModule

      // Fetch dictionary files from public directory
      const [affResponse, dicResponse] = await Promise.all([
        fetch('/dictionaries/sr-latn/sr-Latn.aff'),
        fetch('/dictionaries/sr-latn/sr-Latn.dic'),
      ])

      if (!affResponse.ok || !dicResponse.ok) {
        throw new Error('Failed to fetch dictionary files')
      }

      const affText = await affResponse.text()
      const dicText = await dicResponse.text()

      // Create spell checker instance
      spellChecker.value = NSpell(affText, dicText)
      isReady.value = true
      return true
    } catch (err: any) {
      loadError.value = err.message || 'Failed to load spell checker'
      console.error('Spell checker init failed:', err)
      return false
    } finally {
      isLoading.value = false
    }
  }

  function checkWord(word: string): boolean {
    if (!spellChecker.value) return true // Assume correct if no checker
    // Skip very short words, numbers, and proper nouns (capitalized)
    if (word.length <= 1) return true
    return spellChecker.value.correct(word)
  }

  function suggest(word: string): string[] {
    if (!spellChecker.value) return []
    return spellChecker.value.suggest(word).slice(0, 5)
  }

  function checkText(text: string): SpellIssue[] {
    if (!spellChecker.value || !text) return []

    const issues: SpellIssue[] = []
    const tokens = tokenize(text)

    for (const token of tokens) {
      const word = token.word
      // Skip short words, all-uppercase (acronyms), single letters
      if (word.length <= 2) continue

      // Check both as-is and lowercase
      const isCorrect = checkWord(word) || checkWord(word.toLowerCase())

      if (!isCorrect) {
        // Get suggestions for the lowercase version (more likely to find matches)
        const suggs = suggest(word.toLowerCase())
        // If the original was capitalized, capitalize suggestions too
        const isCapitalized = word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase()
        const finalSuggs = isCapitalized
          ? suggs.map(s => s.charAt(0).toUpperCase() + s.slice(1))
          : suggs

        issues.push({
          word,
          index: token.index,
          suggestions: finalSuggs,
        })
      }
    }

    return issues
  }

  function applyFix(text: string, issue: SpellIssue, replacement: string): string {
    return text.substring(0, issue.index) + replacement + text.substring(issue.index + issue.word.length)
  }

  return {
    init,
    checkWord,
    suggest,
    checkText,
    applyFix,
    isLoading,
    isReady,
    loadError,
  }
}
