import type { Photo, Person, Tag } from '../types'

/**
 * Photo with additional metadata for gallery display
 */
export interface PhotoWithMeta {
  photo: Photo
  taggedPersons: Array<{ person: Person; tag: Tag }>
  sortableDate: number
  displayDate: string
}

/**
 * Timeline period representing a group of photos from the same year
 */
export interface TimelinePeriod {
  year: number
  label: string
  startIndex: number
  endIndex: number
  photoCount: number
}

/**
 * Build timeline data from sorted photos
 * Groups photos by year and creates timeline periods
 */
export function buildTimelineFromPhotos(photos: PhotoWithMeta[]): TimelinePeriod[] {
  if (photos.length === 0) return []

  const periods: TimelinePeriod[] = []
  let currentYear: number | null = null
  let startIndex = 0

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i]
    let year: number | null = null

    if (photo.photo.dateTaken) {
      year = new Date(photo.photo.dateTaken).getFullYear()
    }

    if (year !== currentYear) {
      // Close previous period
      if (currentYear !== null) {
        periods.push({
          year: currentYear,
          label: currentYear === 0 ? 'Unknown' : String(currentYear),
          startIndex,
          endIndex: i - 1,
          photoCount: i - startIndex
        })
      }

      // Start new period
      currentYear = year
      startIndex = i
    }
  }

  // Close final period
  if (currentYear !== null) {
    periods.push({
      year: currentYear,
      label: currentYear === 0 ? 'Unknown' : String(currentYear),
      startIndex,
      endIndex: photos.length - 1,
      photoCount: photos.length - startIndex
    })
  }

  // Handle undated photos (year is null)
  const undatedStart = photos.findIndex(p => !p.photo.dateTaken)
  if (undatedStart !== -1) {
    // Find if there's already an "unknown" period, if not add one
    const hasUnknown = periods.some(p => p.year === 0)
    if (!hasUnknown && undatedStart < photos.length) {
      periods.push({
        year: 0,
        label: 'Unknown',
        startIndex: undatedStart,
        endIndex: photos.length - 1,
        photoCount: photos.length - undatedStart
      })
    }
  }

  return periods
}

/**
 * Find the timeline period that contains a given photo index
 */
export function findPeriodForIndex(periods: TimelinePeriod[], index: number): TimelinePeriod | null {
  return periods.find(p => index >= p.startIndex && index <= p.endIndex) || null
}

/**
 * Calculate the scroll position needed to show a specific year
 */
export function calculateScrollPositionForYear(
  periods: TimelinePeriod[],
  year: number,
  itemHeight: number,
  columnsPerRow: number
): number {
  const period = periods.find(p => p.year === year)
  if (!period) return 0

  // Calculate row index for the start of this period
  const rowIndex = Math.floor(period.startIndex / columnsPerRow)
  return rowIndex * itemHeight
}

/**
 * Calculate which photos are currently visible based on scroll position
 */
export function calculateVisibleRange(
  scrollTop: number,
  containerHeight: number,
  itemHeight: number,
  columnsPerRow: number,
  totalPhotos: number,
  buffer: number = 2
): { start: number; end: number } {
  // Calculate visible rows
  const startRow = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer)
  const visibleRows = Math.ceil(containerHeight / itemHeight) + buffer * 2
  const endRow = startRow + visibleRows

  // Convert to photo indices
  const start = startRow * columnsPerRow
  const end = Math.min((endRow + 1) * columnsPerRow - 1, totalPhotos - 1)

  return { start, end }
}

/**
 * Get decade label for a year (e.g., "1980s")
 */
export function getDecadeLabel(year: number): string {
  if (year === 0) return 'Unknown'
  const decade = Math.floor(year / 10) * 10
  return `${decade}s`
}

/**
 * Group timeline periods by decade for condensed timeline view
 */
export function groupPeriodsByDecade(periods: TimelinePeriod[]): Map<string, TimelinePeriod[]> {
  const decades = new Map<string, TimelinePeriod[]>()

  for (const period of periods) {
    const decadeLabel = getDecadeLabel(period.year)
    if (!decades.has(decadeLabel)) {
      decades.set(decadeLabel, [])
    }
    decades.get(decadeLabel)!.push(period)
  }

  return decades
}

/**
 * Calculate timeline marker positions for rendering
 */
export function calculateTimelineMarkers(
  periods: TimelinePeriod[],
  totalPhotos: number,
  timelineHeight: number
): Array<{ year: number; label: string; y: number; isDecade: boolean }> {
  if (periods.length === 0 || totalPhotos === 0) return []

  const markers: Array<{ year: number; label: string; y: number; isDecade: boolean }> = []
  let lastDecade: number | null = null

  for (const period of periods) {
    // Calculate Y position based on photo index proportion
    const proportionalIndex = period.startIndex / totalPhotos
    const y = proportionalIndex * timelineHeight

    const decade = Math.floor(period.year / 10) * 10
    const isDecade = decade !== lastDecade

    markers.push({
      year: period.year,
      label: period.label,
      y,
      isDecade
    })

    lastDecade = decade
  }

  return markers
}
