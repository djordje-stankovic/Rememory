/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_XAI_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module 'nspell' {
  interface NSpellInstance {
    correct(word: string): boolean
    suggest(word: string): string[]
    spell(word: string): { correct: boolean }
    add(word: string): void
    remove(word: string): void
    wordCharacters(): string | null
    dictionary(dic: string | Buffer): void
    personal(dic: string | Buffer): void
  }
  function nspell(aff: string | Buffer, dic?: string | Buffer): NSpellInstance
  export default nspell
}
