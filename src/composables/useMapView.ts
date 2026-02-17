import { ref, shallowRef } from 'vue'
import type L from 'leaflet'
import type { Person } from '../types'
import { geocodingService, type GeocodedLocation } from '../services/geocodingService'
import { personRepository } from '../db/repositories/PersonRepository'

// Singleton state
const isMapViewActive = ref(false)
const isGeocoding = ref(false)
const geocodedLocations = ref<Map<number, GeocodedLocation>>(new Map())
const geocodingProgress = ref({ current: 0, total: 0 })

// Map instance (shallow ref since Leaflet map is complex object)
const mapInstance = shallowRef<L.Map | null>(null)

/**
 * Geocode all persons with residenceLocation field
 * Uses cached database coordinates when available to avoid API calls
 */
async function geocodePersons(persons: Person[]): Promise<void> {
  // Filter persons with residence location
  const personsWithLocation = persons.filter(p => p.residenceLocation && p.id)

  if (personsWithLocation.length === 0) {
    geocodedLocations.value.clear()
    return
  }

  isGeocoding.value = true
  geocodingProgress.value = { current: 0, total: personsWithLocation.length }

  const newLocations = new Map<number, GeocodedLocation>()

  for (const person of personsWithLocation) {
    // First, check if person has saved coordinates in database (no API call needed)
    if (person.residenceLat !== undefined && person.residenceLng !== undefined) {
      newLocations.set(person.id!, {
        address: person.residenceLocation!,
        lat: person.residenceLat,
        lng: person.residenceLng,
        displayName: person.residenceLocation!,
        timestamp: Date.now(),
      })
      geocodingProgress.value.current++
      continue
    }

    // Check if already geocoded in memory cache
    const cached = geocodingService.getCached(person.residenceLocation!)
    if (cached) {
      newLocations.set(person.id!, cached)
      geocodingProgress.value.current++
      continue
    }

    // Geocode new address (API call) - only when no saved coordinates
    const geocoded = await geocodingService.geocode(person.residenceLocation!)
    if (geocoded) {
      newLocations.set(person.id!, geocoded)
      // Save coordinates to database for future use
      try {
        await personRepository.update(person.id!, {
          residenceLat: geocoded.lat,
          residenceLng: geocoded.lng
        })
      } catch (err) {
        console.warn('Failed to save coordinates for person', person.id, err)
      }
    }
    geocodingProgress.value.current++
  }

  geocodedLocations.value = newLocations
  isGeocoding.value = false
}

/**
 * Get geocoded location for a person
 */
function getPersonLocation(personId: number): GeocodedLocation | undefined {
  return geocodedLocations.value.get(personId)
}

/**
 * Check if a person has a geocoded location
 */
function hasLocation(personId: number): boolean {
  return geocodedLocations.value.has(personId)
}

/**
 * Activate map view
 */
function activateMapView(): void {
  isMapViewActive.value = true
}

/**
 * Deactivate map view and cleanup
 */
function deactivateMapView(): void {
  isMapViewActive.value = false

  // Cleanup map instance
  if (mapInstance.value) {
    mapInstance.value.remove()
    mapInstance.value = null
  }
}

/**
 * Toggle map view
 */
function toggleMapView(): void {
  if (isMapViewActive.value) {
    deactivateMapView()
  } else {
    activateMapView()
  }
}

/**
 * Set the Leaflet map instance
 */
function setMapInstance(map: L.Map | null): void {
  mapInstance.value = map
}

/**
 * Calculate bounds to fit all geocoded locations
 */
function calculateBounds(): L.LatLngBoundsExpression | null {
  const locations = Array.from(geocodedLocations.value.values())

  if (locations.length === 0) return null

  if (locations.length === 1) {
    // Single point - return centered
    return [[locations[0].lat, locations[0].lng]]
  }

  // Multiple points - calculate bounds
  const lats = locations.map(l => l.lat)
  const lngs = locations.map(l => l.lng)

  return [
    [Math.min(...lats), Math.min(...lngs)],
    [Math.max(...lats), Math.max(...lngs)],
  ]
}

/**
 * Zoom map to show specific persons by their IDs
 */
function zoomToPersons(personIds: number[]): void {
  if (!mapInstance.value || personIds.length === 0) return

  // Get locations for these persons
  const locations: { lat: number; lng: number }[] = []
  for (const id of personIds) {
    const loc = geocodedLocations.value.get(id)
    if (loc) {
      locations.push({ lat: loc.lat, lng: loc.lng })
    }
  }

  if (locations.length === 0) return

  if (locations.length === 1) {
    // Single location - zoom to it
    mapInstance.value.setView([locations[0].lat, locations[0].lng], 12, { animate: true })
  } else {
    // Multiple locations - fit bounds
    const lats = locations.map(l => l.lat)
    const lngs = locations.map(l => l.lng)
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ]
    mapInstance.value.fitBounds(bounds, { padding: [50, 50], animate: true })
  }
}

export function useMapView() {
  return {
    // State
    isMapViewActive,
    isGeocoding,
    geocodedLocations,
    geocodingProgress,
    mapInstance,

    // Methods
    geocodePersons,
    getPersonLocation,
    hasLocation,
    activateMapView,
    deactivateMapView,
    toggleMapView,
    setMapInstance,
    calculateBounds,
    zoomToPersons,
  }
}
