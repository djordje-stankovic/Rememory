/**
 * Date formatting utilities for photo and document dates
 */

/**
 * Format date for display on thumbnails (compact format)
 * @param date - ISO date string
 * @param approximate - Whether the date is approximate
 * @param yearOnly - Whether only the year is known
 * @returns Formatted date string like "1985", "~1985", "Jun 1985", "~Jun 1985"
 */
export function formatPhotoDate(
  date?: string,
  approximate?: boolean,
  yearOnly?: boolean
): string | null {
  if (!date) return null

  try {
    const d = new Date(date)
    const prefix = approximate ? '~' : ''

    if (yearOnly) {
      return `${prefix}${d.getFullYear()}`
    }

    // Show month and year for thumbnail view
    const month = d.toLocaleDateString('en-US', { month: 'short' })
    return `${prefix}${month} ${d.getFullYear()}`
  } catch {
    return null
  }
}

/**
 * Format date for detail view (full format)
 * @param date - ISO date string
 * @param approximate - Whether the date is approximate
 * @param yearOnly - Whether only the year is known
 * @returns Formatted date string like "January 15, 1985", "~1985"
 */
export function formatFullDate(
  date?: string,
  approximate?: boolean,
  yearOnly?: boolean
): string | null {
  if (!date) return null

  try {
    const d = new Date(date)
    const prefix = approximate ? '~' : ''

    if (yearOnly) {
      return `${prefix}${d.getFullYear()}`
    }

    const formatted = d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
    return `${prefix}${formatted}`
  } catch {
    return null
  }
}

/**
 * Extract just the year from a date
 * @param date - ISO date string
 * @param approximate - Whether the date is approximate
 * @returns Year string like "1985" or "~1985"
 */
export function extractYear(
  date?: string,
  approximate?: boolean
): string | null {
  if (!date) return null

  try {
    const d = new Date(date)
    const prefix = approximate ? '~' : ''
    return `${prefix}${d.getFullYear()}`
  } catch {
    return null
  }
}

/**
 * Format date for input fields (YYYY-MM-DD format)
 * @param date - ISO date string
 * @returns Date string in YYYY-MM-DD format for input[type="date"]
 */
export function formatDateForInput(date?: string): string {
  if (!date) return ''

  try {
    const d = new Date(date)
    return d.toISOString().split('T')[0]
  } catch {
    return ''
  }
}

/**
 * Parse date input to ISO string
 * @param dateInput - Date string in YYYY-MM-DD or YYYY format
 * @param yearOnly - Whether this is year-only input
 * @returns ISO date string
 */
export function parseDateInput(dateInput: string, yearOnly?: boolean): string | undefined {
  if (!dateInput) return undefined

  try {
    if (yearOnly && /^\d{4}$/.test(dateInput)) {
      // Year only: set to January 1st of that year
      return new Date(`${dateInput}-01-01`).toISOString()
    }
    return new Date(dateInput).toISOString()
  } catch {
    return undefined
  }
}
