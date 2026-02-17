import { lifeEventRepository } from '../db/repositories/LifeEventRepository'
import { personRepository } from '../db/repositories/PersonRepository'
import { geocodingService } from './geocodingService'
import type { Person, LifeEvent, LifeEventType } from '../types'

/**
 * Sync person details to auto-generated LifeEvents.
 *
 * - Only creates/updates events with source='auto'
 * - Never touches events without source='auto' (manual/seed/legacy)
 * - Idempotent: safe to call multiple times
 * - Handles geocoding for birthPlace via rate-limited geocodingService
 */
export async function syncPersonToLifeEvents(personId: number): Promise<void> {
  const person = await personRepository.getById(personId)
  if (!person) return

  const existingEvents = await lifeEventRepository.getByPersonId(personId)

  const findAutoEvent = (type: LifeEventType): LifeEvent | undefined =>
    existingEvents.find(e => e.type === type && e.source === 'auto')

  const hasManualEvent = (type: LifeEventType): boolean =>
    existingEvents.some(e => e.type === type && e.source !== 'auto')

  await syncBirthEvent(person, findAutoEvent('birth'), hasManualEvent('birth'))
  await syncDeathEvent(person, findAutoEvent('death'), hasManualEvent('death'))
  await syncResidenceEvent(person, findAutoEvent('residence'), hasManualEvent('residence'))
}

async function syncBirthEvent(
  person: Person,
  existingAuto: LifeEvent | undefined,
  hasManual: boolean
): Promise<void> {
  const hasBirthData = person.birthDate || person.birthPlace

  if (!hasBirthData) {
    if (existingAuto?.id) await lifeEventRepository.delete(existingAuto.id)
    return
  }

  // If a manual birth event exists and there's no auto event, don't create one
  if (hasManual && !existingAuto) return

  const yearStart = person.birthDate
    ? parseInt(person.birthDate.substring(0, 4))
    : undefined

  if (yearStart !== undefined && isNaN(yearStart)) return

  let lat: number | undefined
  let lng: number | undefined
  if (person.birthPlace) {
    const geocoded = await geocodingService.geocode(person.birthPlace)
    if (geocoded) {
      lat = geocoded.lat
      lng = geocoded.lng
    }
  }

  const eventData = {
    personId: person.id!,
    type: 'birth' as LifeEventType,
    title: 'Rođenje',
    location: person.birthPlace || 'Nepoznato',
    lat,
    lng,
    yearStart: yearStart ?? new Date().getFullYear(),
    source: 'auto' as const,
  }

  if (existingAuto?.id) {
    await lifeEventRepository.update(existingAuto.id, eventData)
  } else if (!hasManual) {
    await lifeEventRepository.create(eventData)
  }
}

async function syncDeathEvent(
  person: Person,
  existingAuto: LifeEvent | undefined,
  hasManual: boolean
): Promise<void> {
  if (!person.deathDate) {
    if (existingAuto?.id) await lifeEventRepository.delete(existingAuto.id)
    return
  }

  if (hasManual && !existingAuto) return

  const yearStart = parseInt(person.deathDate.substring(0, 4))
  if (isNaN(yearStart)) return

  const deathLocation = person.residenceLocation || person.birthPlace || 'Nepoznato'
  let lat: number | undefined
  let lng: number | undefined

  if (person.residenceLocation && person.residenceLat != null && person.residenceLng != null) {
    lat = person.residenceLat
    lng = person.residenceLng
  } else if (deathLocation !== 'Nepoznato') {
    const geocoded = await geocodingService.geocode(deathLocation)
    if (geocoded) {
      lat = geocoded.lat
      lng = geocoded.lng
    }
  }

  const eventData = {
    personId: person.id!,
    type: 'death' as LifeEventType,
    title: 'Smrt',
    location: deathLocation,
    lat,
    lng,
    yearStart,
    source: 'auto' as const,
  }

  if (existingAuto?.id) {
    await lifeEventRepository.update(existingAuto.id, eventData)
  } else if (!hasManual) {
    await lifeEventRepository.create(eventData)
  }
}

async function syncResidenceEvent(
  person: Person,
  existingAuto: LifeEvent | undefined,
  hasManual: boolean
): Promise<void> {
  if (!person.residenceLocation) {
    if (existingAuto?.id) await lifeEventRepository.delete(existingAuto.id)
    return
  }

  if (hasManual && !existingAuto) return

  let yearStart = new Date().getFullYear()
  if (person.birthDate) {
    const by = parseInt(person.birthDate.substring(0, 4))
    if (!isNaN(by)) yearStart = by + 18
  }

  const eventData = {
    personId: person.id!,
    type: 'residence' as LifeEventType,
    title: `Život u ${person.residenceLocation.split(',')[0]}`,
    location: person.residenceLocation,
    lat: person.residenceLat,
    lng: person.residenceLng,
    yearStart,
    source: 'auto' as const,
  }

  if (existingAuto?.id) {
    await lifeEventRepository.update(existingAuto.id, eventData)
  } else if (!hasManual) {
    await lifeEventRepository.create(eventData)
  }
}
