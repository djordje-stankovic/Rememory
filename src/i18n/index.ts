import { createI18n } from 'vue-i18n'
import sr from './locales/sr'
import en from './locales/en'

const LS_KEY = 'rememory-locale'

function getSavedLocale(): string {
  try {
    const saved = localStorage.getItem(LS_KEY)
    if (saved === 'en' || saved === 'sr') return saved
  } catch { /* ignore */ }
  return 'sr'
}

export const i18n = createI18n({
  legacy: false,
  locale: getSavedLocale(),
  fallbackLocale: 'sr',
  messages: { sr, en },
})

export function setLocale(locale: 'sr' | 'en') {
  i18n.global.locale.value = locale
  localStorage.setItem(LS_KEY, locale)
}

export function getLocale(): 'sr' | 'en' {
  return i18n.global.locale.value as 'sr' | 'en'
}
