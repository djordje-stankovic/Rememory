import { db } from './index'
import { lifeEventRepository } from './repositories/LifeEventRepository'
import type { LifeEvent } from '../types'

/**
 * Serbian cities with coordinates for realistic life event locations
 */
const SERBIAN_LOCATIONS = [
  { name: 'Beograd, Srbija', lat: 44.8176, lng: 20.4633 },
  { name: 'Niš, Srbija', lat: 43.3209, lng: 21.8954 },
  { name: 'Kragujevac, Srbija', lat: 44.0128, lng: 20.9114 },
  { name: 'Novi Sad, Srbija', lat: 45.2671, lng: 19.8335 },
  { name: 'Čačak, Srbija', lat: 43.8914, lng: 20.3497 },
  { name: 'Užice, Srbija', lat: 43.8587, lng: 19.8489 },
  { name: 'Jagodina, Srbija', lat: 43.9775, lng: 21.2614 },
  { name: 'Leskovac, Srbija', lat: 42.9981, lng: 21.9461 },
  { name: 'Kruševac, Srbija', lat: 43.5808, lng: 21.3264 },
  { name: 'Paraćin, Srbija', lat: 43.8631, lng: 21.4067 },
  { name: 'Vranje, Srbija', lat: 42.5514, lng: 21.9003 },
  { name: 'Smederevo, Srbija', lat: 44.6628, lng: 20.9275 },
  { name: 'Valjevo, Srbija', lat: 44.2710, lng: 19.8875 },
  { name: 'Požarevac, Srbija', lat: 44.6213, lng: 21.1867 },
  { name: 'Šabac, Srbija', lat: 44.7553, lng: 19.6903 },
  { name: 'Kraljevo, Srbija', lat: 43.7233, lng: 20.6869 },
  { name: 'Zrenjanin, Srbija', lat: 45.3816, lng: 20.3904 },
  { name: 'Subotica, Srbija', lat: 46.1003, lng: 19.6658 },
  { name: 'Sombor, Srbija', lat: 45.7742, lng: 19.1122 },
  { name: 'Pirot, Srbija', lat: 43.1531, lng: 22.5856 },
]

const SCHOOLS = [
  'Osnovna škola',
  'Gimnazija',
  'Ekonomska škola',
  'Tehnička škola',
  'Pravni fakultet',
  'Ekonomski fakultet',
  'Mašinski fakultet',
  'Medicinski fakultet',
  'Filozofski fakultet',
  'Elektrotehnički fakultet',
]

const WORKPLACES = [
  'Fabrika',
  'Bolnica',
  'Škola',
  'Opština',
  'Pošta',
  'Zadruga',
  'Vojska',
  'Trgovina',
  'Građevinarstvo',
  'Železnica',
  'EPS',
  'Telekom',
  'Banka',
  'Policija',
]

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function pickLocation() {
  return pick(SERBIAN_LOCATIONS)
}

function randomYear(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

/**
 * Generate life events for a single person based on their birth year and generation.
 */
function generateEventsForPerson(
  personId: number,
  firstName: string,
  birthYear: number,
  gen: number,
  gender: string | undefined
): Omit<LifeEvent, 'id' | 'createdAt' | 'updatedAt'>[] {
  const events: Omit<LifeEvent, 'id' | 'createdAt' | 'updatedAt'>[] = []
  const birthLoc = pickLocation()

  // Birth
  events.push({
    personId,
    type: 'birth',
    title: `Rođenje`,
    location: birthLoc.name,
    lat: birthLoc.lat,
    lng: birthLoc.lng,
    yearStart: birthYear,
    description: `${firstName} je rođen/a u ${birthLoc.name.split(',')[0]}.`,
  })

  // School (age 7-14 for elementary, 15-18 for high school, 19-23 for university)
  const elemLoc = Math.random() > 0.5 ? birthLoc : pickLocation()
  events.push({
    personId,
    type: 'school',
    title: 'Osnovna škola',
    location: elemLoc.name,
    lat: elemLoc.lat,
    lng: elemLoc.lng,
    yearStart: birthYear + 7,
    yearEnd: birthYear + 14,
  })

  if (Math.random() > 0.2) {
    const hsLoc = Math.random() > 0.4 ? elemLoc : pickLocation()
    const schoolName = pick(SCHOOLS.slice(1, 5))
    events.push({
      personId,
      type: 'school',
      title: schoolName,
      location: hsLoc.name,
      lat: hsLoc.lat,
      lng: hsLoc.lng,
      yearStart: birthYear + 15,
      yearEnd: birthYear + 18,
    })

    // University (50% chance)
    if (Math.random() > 0.5) {
      const uniLoc = Math.random() > 0.3 ? { name: 'Beograd, Srbija', lat: 44.8176, lng: 20.4633 } : pickLocation()
      const faculty = pick(SCHOOLS.slice(4))
      events.push({
        personId,
        type: 'school',
        title: faculty,
        location: uniLoc.name,
        lat: uniLoc.lat,
        lng: uniLoc.lng,
        yearStart: birthYear + 19,
        yearEnd: birthYear + 23,
      })
    }
  }

  // Military (men, older generations)
  if (gender === 'male' && gen <= 2 && Math.random() > 0.3) {
    const milLoc = pickLocation()
    const milYear = birthYear + 18
    events.push({
      personId,
      type: 'military',
      title: 'Vojni rok',
      location: milLoc.name,
      lat: milLoc.lat,
      lng: milLoc.lng,
      yearStart: milYear,
      yearEnd: milYear + 1,
      description: 'Služenje vojnog roka u JNA.',
    })
  }

  // WW2 for gen 0-1 (if birthYear < 1930)
  if (birthYear < 1930 && gender === 'male') {
    events.push({
      personId,
      type: 'military',
      title: 'Drugi svetski rat',
      location: 'Jugoslavija',
      lat: 44.0, lng: 20.5,
      yearStart: 1941,
      yearEnd: 1945,
      description: 'Učestvovao u Drugom svetskom ratu.',
    })
  }

  // Work (1-3 jobs)
  const numJobs = randomYear(1, 3)
  let workStartYear = birthYear + (Math.random() > 0.5 ? 23 : 19)
  for (let i = 0; i < numJobs; i++) {
    const workLoc = pickLocation()
    const duration = randomYear(3, 15)
    const workplace = pick(WORKPLACES)
    events.push({
      personId,
      type: 'work',
      title: workplace,
      location: workLoc.name,
      lat: workLoc.lat,
      lng: workLoc.lng,
      yearStart: Math.round(workStartYear),
      yearEnd: Math.round(workStartYear + duration),
      description: `Rad u ${workplace.toLowerCase()} u ${workLoc.name.split(',')[0]}.`,
    })
    workStartYear += duration + randomYear(0, 2)
  }

  // Marriage
  if (gen < 4 && Math.random() > 0.2) {
    const marriageLoc = pickLocation()
    const marriageYear = birthYear + randomYear(20, 30)
    events.push({
      personId,
      type: 'marriage',
      title: 'Venčanje',
      location: marriageLoc.name,
      lat: marriageLoc.lat,
      lng: marriageLoc.lng,
      yearStart: marriageYear,
      description: `Venčanje u ${marriageLoc.name.split(',')[0]}.`,
    })
  }

  // Residence changes (1-3)
  const numResidences = randomYear(1, 3)
  let resYear = birthYear + randomYear(18, 25)
  for (let i = 0; i < numResidences; i++) {
    const resLoc = pickLocation()
    const duration = randomYear(5, 20)
    events.push({
      personId,
      type: 'residence',
      title: `Život u ${resLoc.name.split(',')[0]}`,
      location: resLoc.name,
      lat: resLoc.lat,
      lng: resLoc.lng,
      yearStart: Math.round(resYear),
      yearEnd: Math.round(resYear + duration),
    })
    resYear += duration
  }

  // Death for gen 0 and some gen 1 (older members)
  if (gen === 0 || (gen === 1 && Math.random() > 0.5)) {
    const deathYear = birthYear + randomYear(60, 85)
    if (deathYear <= 2025) {
      const deathLoc = pickLocation()
      events.push({
        personId,
        type: 'death',
        title: 'Smrt',
        location: deathLoc.name,
        lat: deathLoc.lat,
        lng: deathLoc.lng,
        yearStart: deathYear,
      })
    }
  }

  return events
}

/**
 * Seed life events for ALL persons in the database that don't have events yet.
 * Generates random but realistic events based on generation and gender.
 */
export async function seedStankovicLifeEvents(): Promise<number> {
  const members = await db.persons.toArray()

  console.log(`[seed] Found ${members.length} persons in database`)

  // Estimate birth years from generation
  const genBirthBase: Record<number, number> = {
    0: 1900, // founder
    1: 1930, // children
    2: 1958, // grandchildren
    3: 1985, // great-grandchildren
    4: 2010, // great-great-grandchildren
  }

  let totalEvents = 0

  for (const member of members) {
    if (!member.id) continue

    // Skip if already has life events
    const existing = await lifeEventRepository.getByPersonId(member.id)
    if (existing.length > 0) {
      console.log(`[seed] Skipping ${member.firstName} ${member.lastName} (already has ${existing.length} events)`)
      continue
    }

    const gen = member.treeGeneration ?? 0
    const baseBirthYear = genBirthBase[gen] ?? 1970

    // Parse actual birth year from birthDate if available
    let birthYear = baseBirthYear + randomYear(-5, 5)
    if (member.birthDate) {
      const parsed = parseInt(member.birthDate.substring(0, 4))
      if (!isNaN(parsed)) birthYear = parsed
    }

    const events = generateEventsForPerson(
      member.id,
      member.firstName,
      birthYear,
      gen,
      member.gender
    )

    for (const event of events) {
      await lifeEventRepository.create(event)
    }

    totalEvents += events.length
    console.log(`[seed] ${member.firstName} ${member.lastName} (gen ${gen}, birth ~${birthYear}): ${events.length} events`)
  }

  console.log(`[seed] Done! Created ${totalEvents} life events for ${members.length} members`)
  return totalEvents
}
