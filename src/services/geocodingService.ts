/**
 * Geocoding service using Nominatim (OpenStreetMap) API
 * Rate limited to 1 request per second per Nominatim usage policy
 */

export interface GeocodedLocation {
  address: string       // Original query
  lat: number
  lng: number
  displayName: string   // Full formatted address from Nominatim
  timestamp: number     // Cache timestamp
}

// In-memory cache
const cache = new Map<string, GeocodedLocation>()

// Rate limiting state
let lastRequestTime = 0
const MIN_REQUEST_INTERVAL = 1100 // 1.1 seconds to be safe

/**
 * Normalize address for cache key (lowercase, trim)
 */
function normalizeAddress(address: string): string {
  return address.toLowerCase().trim()
}

/**
 * Wait for rate limit
 */
async function waitForRateLimit(): Promise<void> {
  const now = Date.now()
  const timeSinceLastRequest = now - lastRequestTime

  if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
    const waitTime = MIN_REQUEST_INTERVAL - timeSinceLastRequest
    await new Promise(resolve => setTimeout(resolve, waitTime))
  }

  lastRequestTime = Date.now()
}

/**
 * Geocode a single address using Nominatim
 */
async function geocode(address: string): Promise<GeocodedLocation | null> {
  if (!address || !address.trim()) return null

  const normalizedAddress = normalizeAddress(address)

  // Check cache first
  const cached = cache.get(normalizedAddress)
  if (cached) {
    return cached
  }

  try {
    // Wait for rate limit
    await waitForRateLimit()

    const encodedAddress = encodeURIComponent(address.trim())
    const url = `https://nominatim.openstreetmap.org/search?q=${encodedAddress}&format=json&limit=1`

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'KeepMemories/1.0 (family-tree-app)',
      },
    })

    if (!response.ok) {
      console.error('Geocoding request failed:', response.status)
      return null
    }

    const results = await response.json()

    if (!results || results.length === 0) {
      console.warn('No geocoding results for:', address)
      return null
    }

    const result = results[0]
    const geocoded: GeocodedLocation = {
      address: address.trim(),
      lat: parseFloat(result.lat),
      lng: parseFloat(result.lon),
      displayName: result.display_name,
      timestamp: Date.now(),
    }

    // Cache the result
    cache.set(normalizedAddress, geocoded)

    return geocoded
  } catch (error) {
    console.error('Geocoding error for address:', address, error)
    return null
  }
}

/**
 * Geocode multiple addresses with rate limiting
 * Returns a Map of original address -> GeocodedLocation
 */
async function geocodeMany(addresses: string[]): Promise<Map<string, GeocodedLocation>> {
  const results = new Map<string, GeocodedLocation>()

  // Filter out empty addresses and deduplicate
  const uniqueAddresses = [...new Set(
    addresses.filter(a => a && a.trim())
  )]

  for (const address of uniqueAddresses) {
    const geocoded = await geocode(address)
    if (geocoded) {
      results.set(address, geocoded)
    }
  }

  return results
}

/**
 * Get cached location (if available)
 */
function getCached(address: string): GeocodedLocation | null {
  if (!address) return null
  return cache.get(normalizeAddress(address)) || null
}

/**
 * Check if an address is cached
 */
function isCached(address: string): boolean {
  if (!address) return false
  return cache.has(normalizeAddress(address))
}

/**
 * Clear the cache
 */
function clearCache(): void {
  cache.clear()
}

/**
 * Get all cached locations
 */
function getAllCached(): Map<string, GeocodedLocation> {
  return new Map(cache)
}

/**
 * Get cache size
 */
function getCacheSize(): number {
  return cache.size
}

/**
 * Search for locations (returns multiple results for autocomplete)
 */
async function search(query: string, limit: number = 5): Promise<GeocodedLocation[]> {
  if (!query || query.trim().length < 2) return []

  try {
    // Wait for rate limit
    await waitForRateLimit()

    const encodedQuery = encodeURIComponent(query.trim())
    const url = `https://nominatim.openstreetmap.org/search?q=${encodedQuery}&format=json&limit=${limit}&addressdetails=1`

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'KeepMemories/1.0 (family-tree-app)',
      },
    })

    if (!response.ok) {
      console.error('Geocoding search failed:', response.status)
      return []
    }

    const results = await response.json()

    if (!results || results.length === 0) {
      return []
    }

    return results.map((result: any) => ({
      address: query.trim(),
      lat: parseFloat(result.lat),
      lng: parseFloat(result.lon),
      displayName: result.display_name,
      timestamp: Date.now(),
    }))
  } catch (error) {
    console.error('Geocoding search error:', error)
    return []
  }
}

export const geocodingService = {
  geocode,
  geocodeMany,
  search,
  getCached,
  isCached,
  clearCache,
  getAllCached,
  getCacheSize,
}
