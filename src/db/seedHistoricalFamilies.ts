/**
 * Seed script for historical Serbian dynasties
 * Creates family trees for: Nemanjići, Obrenovići, Karađorđevići
 *
 * Sources:
 * - https://en.wikipedia.org/wiki/Nemanjić_dynasty
 * - https://en.wikipedia.org/wiki/House_of_Obrenović
 * - https://en.wikipedia.org/wiki/House_of_Karađorđević
 */

import { db } from './index'
import { familyRepository } from './repositories/FamilyRepository'
import { personRepository } from './repositories/PersonRepository'
import { relationshipRepository } from './repositories/RelationshipRepository'

interface PersonData {
  firstName: string
  lastName: string
  gender: 'male' | 'female'
  birthDate?: string
  deathDate?: string
  birthPlace?: string
  bio?: string
  nickname?: string
}

interface RelationshipData {
  person1Index: number
  person2Index: number
  type: 'child' | 'spouse'
}

interface FamilyData {
  name: string
  birthPlace?: string
  description?: string
  persons: PersonData[]
  relationships: RelationshipData[]
}

// ============================================
// NEMANJIĆ DYNASTY (1166-1371)
// ============================================
const nemanjicFamily: FamilyData = {
  name: 'Nemanjić',
  birthPlace: 'Ribnica, Raška',
  description: 'Srpska srednjovekovna vladarska dinastija koja je vladala Srbijom od 1166. do 1371. godine.',
  persons: [
    // Generation 0 - Founder
    {
      firstName: 'Stefan',
      lastName: 'Nemanja',
      nickname: 'Simeon Mirotočivi',
      gender: 'male',
      birthDate: '1113-01-01',
      deathDate: '1199-02-13',
      birthPlace: 'Ribnica, Zeta',
      bio: 'Veliki župan Srbije (1166-1196), osnivač dinastije Nemanjića. Kasnije se zamonašio pod imenom Simeon. Proglašen za sveca Srpske pravoslavne crkve.'
    },
    {
      firstName: 'Ana',
      lastName: 'Nemanjić',
      nickname: 'Anastasija',
      gender: 'female',
      birthDate: '1120-01-01',
      deathDate: '1200-01-01',
      birthPlace: 'Srbija',
      bio: 'Supruga Stefana Nemanje. Kasnije se zamonašila pod imenom Anastasija.'
    },
    // Generation 1 - Children of Stefan Nemanja
    {
      firstName: 'Vukan',
      lastName: 'Nemanjić',
      gender: 'male',
      birthDate: '1165-01-01',
      deathDate: '1209-01-01',
      birthPlace: 'Raška',
      bio: 'Najstariji sin Stefana Nemanje. Veliki župan Srbije (1202-1204).'
    },
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Prvovenčani',
      gender: 'male',
      birthDate: '1165-01-01',
      deathDate: '1228-09-24',
      birthPlace: 'Raška',
      bio: 'Drugi sin Stefana Nemanje. Prvi srpski kralj (1217-1228). Krunisan od strane pape Honorija III.'
    },
    {
      firstName: 'Rastko',
      lastName: 'Nemanjić',
      nickname: 'Sveti Sava',
      gender: 'male',
      birthDate: '1175-01-01',
      deathDate: '1236-01-14',
      birthPlace: 'Raška',
      bio: 'Najmlađi sin Stefana Nemanje. Prvi srpski arhiepiskop (1219-1236). Prosvetitelj i svetac Srpske pravoslavne crkve.'
    },
    // Generation 2 - Children of Stefan Prvovenčani
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Radoslav',
      gender: 'male',
      birthDate: '1192-01-01',
      deathDate: '1234-01-01',
      birthPlace: 'Srbija',
      bio: 'Sin Stefana Prvovenčanog. Kralj Srbije (1228-1234).'
    },
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Vladislav',
      gender: 'male',
      birthDate: '1198-01-01',
      deathDate: '1269-01-01',
      birthPlace: 'Srbija',
      bio: 'Sin Stefana Prvovenčanog. Kralj Srbije (1234-1243).'
    },
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Uroš I',
      gender: 'male',
      birthDate: '1200-01-01',
      deathDate: '1277-05-01',
      birthPlace: 'Srbija',
      bio: 'Sin Stefana Prvovenčanog. Kralj Srbije (1243-1276). Nazivan "Veliki".'
    },
    {
      firstName: 'Jelena',
      lastName: 'Anžujska',
      gender: 'female',
      birthDate: '1236-01-01',
      deathDate: '1314-02-08',
      birthPlace: 'Francuska',
      bio: 'Supruga kralja Uroša I. Francuska princeza, kasnije proglašena za srpsku sveticu.'
    },
    // Generation 3 - Children of Uroš I
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Dragutin',
      gender: 'male',
      birthDate: '1252-01-01',
      deathDate: '1316-03-12',
      birthPlace: 'Srbija',
      bio: 'Sin kralja Uroša I. Kralj Srbije (1276-1282).'
    },
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Milutin',
      gender: 'male',
      birthDate: '1253-01-01',
      deathDate: '1321-10-29',
      birthPlace: 'Srbija',
      bio: 'Sin kralja Uroša I. Kralj Srbije (1282-1321). Jedan od najmoćnijih srpskih vladara.'
    },
    {
      firstName: 'Simonida',
      lastName: 'Paleolog',
      gender: 'female',
      birthDate: '1294-01-01',
      deathDate: '1340-01-01',
      birthPlace: 'Konstantinopolj',
      bio: 'Vizantijska princeza, supruga kralja Milutina.'
    },
    // Generation 4 - Children of Milutin
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Dečanski',
      gender: 'male',
      birthDate: '1285-01-01',
      deathDate: '1331-11-11',
      birthPlace: 'Srbija',
      bio: 'Sin kralja Milutina. Kralj Srbije (1322-1331). Ktitor manastira Visoki Dečani.'
    },
    {
      firstName: 'Marija',
      lastName: 'Paleolog',
      gender: 'female',
      birthDate: '1300-01-01',
      deathDate: '1355-01-01',
      birthPlace: 'Vizantija',
      bio: 'Supruga Stefana Dečanskog, majka cara Dušana.'
    },
    // Generation 5 - Stefan Dušan
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Dušan Silni',
      gender: 'male',
      birthDate: '1308-01-01',
      deathDate: '1355-12-20',
      birthPlace: 'Srbija',
      bio: 'Car Srbije i Grka (1346-1355). Najmoćniji srpski vladar, pod njim je Srbija dostigla najveći teritorijalni opseg.'
    },
    {
      firstName: 'Jelena',
      lastName: 'Bugarska',
      gender: 'female',
      birthDate: '1310-01-01',
      deathDate: '1376-01-01',
      birthPlace: 'Bugarska',
      bio: 'Bugarska princeza, supruga cara Dušana, carica Srbije.'
    },
    // Generation 6 - Uroš V
    {
      firstName: 'Stefan',
      lastName: 'Nemanjić',
      nickname: 'Uroš V',
      gender: 'male',
      birthDate: '1337-01-01',
      deathDate: '1371-12-04',
      birthPlace: 'Srbija',
      bio: 'Poslednji car Srpskog carstva (1355-1371). Nazivan "Nejaki" zbog slabljenja centralne vlasti.'
    }
  ],
  relationships: [
    // Stefan Nemanja + Ana
    { person1Index: 0, person2Index: 1, type: 'spouse' },
    // Their children
    { person1Index: 2, person2Index: 0, type: 'child' }, // Vukan -> Stefan
    { person1Index: 2, person2Index: 1, type: 'child' }, // Vukan -> Ana
    { person1Index: 3, person2Index: 0, type: 'child' }, // Stefan Prvovenčani -> Stefan
    { person1Index: 3, person2Index: 1, type: 'child' }, // Stefan Prvovenčani -> Ana
    { person1Index: 4, person2Index: 0, type: 'child' }, // Rastko/Sava -> Stefan
    { person1Index: 4, person2Index: 1, type: 'child' }, // Rastko/Sava -> Ana
    // Children of Stefan Prvovenčani
    { person1Index: 5, person2Index: 3, type: 'child' }, // Radoslav -> Prvovenčani
    { person1Index: 6, person2Index: 3, type: 'child' }, // Vladislav -> Prvovenčani
    { person1Index: 7, person2Index: 3, type: 'child' }, // Uroš I -> Prvovenčani
    // Uroš I + Jelena Anžujska
    { person1Index: 7, person2Index: 8, type: 'spouse' },
    // Children of Uroš I
    { person1Index: 9, person2Index: 7, type: 'child' },  // Dragutin -> Uroš I
    { person1Index: 9, person2Index: 8, type: 'child' },  // Dragutin -> Jelena
    { person1Index: 10, person2Index: 7, type: 'child' }, // Milutin -> Uroš I
    { person1Index: 10, person2Index: 8, type: 'child' }, // Milutin -> Jelena
    // Milutin + Simonida
    { person1Index: 10, person2Index: 11, type: 'spouse' },
    // Stefan Dečanski (son of Milutin from earlier marriage)
    { person1Index: 12, person2Index: 10, type: 'child' }, // Dečanski -> Milutin
    // Dečanski + Marija
    { person1Index: 12, person2Index: 13, type: 'spouse' },
    // Stefan Dušan
    { person1Index: 14, person2Index: 12, type: 'child' }, // Dušan -> Dečanski
    { person1Index: 14, person2Index: 13, type: 'child' }, // Dušan -> Marija
    // Dušan + Jelena Bugarska
    { person1Index: 14, person2Index: 15, type: 'spouse' },
    // Uroš V
    { person1Index: 16, person2Index: 14, type: 'child' }, // Uroš V -> Dušan
    { person1Index: 16, person2Index: 15, type: 'child' }, // Uroš V -> Jelena
  ]
}

// ============================================
// OBRENOVIĆ DYNASTY (1815-1903)
// ============================================
const obrenovicFamily: FamilyData = {
  name: 'Obrenović',
  birthPlace: 'Srednja Dobrinja',
  description: 'Srpska vladarska dinastija koja je vladala Srbijom 1815-1842. i 1858-1903.',
  persons: [
    // Generation 0 - Founder
    {
      firstName: 'Miloš',
      lastName: 'Obrenović',
      nickname: 'Veliki',
      gender: 'male',
      birthDate: '1783-03-18',
      deathDate: '1860-09-26',
      birthPlace: 'Srednja Dobrinja',
      bio: 'Vođa Drugog srpskog ustanka. Knez Srbije (1815-1839, 1858-1860). Osnivač dinastije Obrenović.'
    },
    {
      firstName: 'Ljubica',
      lastName: 'Obrenović',
      gender: 'female',
      birthDate: '1788-01-01',
      deathDate: '1843-04-21',
      birthPlace: 'Srbija',
      bio: 'Supruga kneza Miloša Obrenovića. Kneginja Srbije.'
    },
    // Generation 1
    {
      firstName: 'Milan',
      lastName: 'Obrenović',
      nickname: 'II',
      gender: 'male',
      birthDate: '1819-10-21',
      deathDate: '1839-07-08',
      birthPlace: 'Kragujevac',
      bio: 'Sin kneza Miloša. Knez Srbije samo 26 dana 1839. godine.'
    },
    {
      firstName: 'Mihailo',
      lastName: 'Obrenović',
      nickname: 'III',
      gender: 'male',
      birthDate: '1823-09-16',
      deathDate: '1868-06-10',
      birthPlace: 'Kragujevac',
      bio: 'Sin kneza Miloša. Knez Srbije (1839-1842, 1860-1868). Ubijen u atentatu.'
    },
    {
      firstName: 'Julija',
      lastName: 'Obrenović',
      gender: 'female',
      birthDate: '1831-03-06',
      deathDate: '1919-03-18',
      birthPlace: 'Budimpešta',
      bio: 'Supruga kneza Mihaila. Kneginja Srbije.'
    },
    {
      firstName: 'Jevrem',
      lastName: 'Obrenović',
      gender: 'male',
      birthDate: '1790-01-01',
      deathDate: '1856-01-01',
      birthPlace: 'Srbija',
      bio: 'Brat kneza Miloša Obrenovića.'
    },
    // Generation 2 (from Jevrem's line)
    {
      firstName: 'Miloš',
      lastName: 'Obrenović',
      gender: 'male',
      birthDate: '1829-01-01',
      deathDate: '1860-01-01',
      birthPlace: 'Srbija',
      bio: 'Sin Jevrema Obrenovića, otac kralja Milana.'
    },
    {
      firstName: 'Marija',
      lastName: 'Obrenović',
      gender: 'female',
      birthDate: '1831-01-01',
      deathDate: '1879-01-01',
      birthPlace: 'Moldavija',
      bio: 'Supruga Miloša Obrenovića (sina Jevremovog), majka kralja Milana. Rođena kao Elena Maria Catargiu.'
    },
    // Generation 3
    {
      firstName: 'Milan',
      lastName: 'Obrenović',
      nickname: 'I',
      gender: 'male',
      birthDate: '1854-08-22',
      deathDate: '1901-02-11',
      birthPlace: 'Mărășești, Moldavija',
      bio: 'Knez Srbije (1868-1882), zatim prvi kralj Srbije (1882-1889). Abdicirao u korist sina.'
    },
    {
      firstName: 'Natalija',
      lastName: 'Obrenović',
      gender: 'female',
      birthDate: '1859-05-14',
      deathDate: '1941-05-08',
      birthPlace: 'Firenca',
      bio: 'Supruga kralja Milana. Kraljica Srbije. Rođena kao Natalija Keško.'
    },
    // Generation 4 - Last of the dynasty
    {
      firstName: 'Aleksandar',
      lastName: 'Obrenović',
      nickname: 'I',
      gender: 'male',
      birthDate: '1876-08-14',
      deathDate: '1903-06-11',
      birthPlace: 'Beograd',
      bio: 'Poslednji kralj Srbije iz dinastije Obrenović (1889-1903). Ubijen u Majskom prevratu zajedno sa suprugom.'
    },
    {
      firstName: 'Draga',
      lastName: 'Obrenović',
      gender: 'female',
      birthDate: '1864-09-11',
      deathDate: '1903-06-11',
      birthPlace: 'Gornji Milanovac',
      bio: 'Supruga kralja Aleksandra. Ubijena zajedno sa njim u Majskom prevratu. Rođena kao Draga Mašin.'
    }
  ],
  relationships: [
    // Miloš + Ljubica
    { person1Index: 0, person2Index: 1, type: 'spouse' },
    // Their children
    { person1Index: 2, person2Index: 0, type: 'child' }, // Milan II
    { person1Index: 2, person2Index: 1, type: 'child' },
    { person1Index: 3, person2Index: 0, type: 'child' }, // Mihailo
    { person1Index: 3, person2Index: 1, type: 'child' },
    // Mihailo + Julija
    { person1Index: 3, person2Index: 4, type: 'spouse' },
    // Jevrem is brother of Miloš (share same parents, but we'll just note this)
    // Miloš (Jevrem's son) + Marija
    { person1Index: 6, person2Index: 5, type: 'child' }, // Miloš -> Jevrem
    { person1Index: 6, person2Index: 7, type: 'spouse' },
    // Milan I
    { person1Index: 8, person2Index: 6, type: 'child' },
    { person1Index: 8, person2Index: 7, type: 'child' },
    // Milan I + Natalija
    { person1Index: 8, person2Index: 9, type: 'spouse' },
    // Aleksandar I
    { person1Index: 10, person2Index: 8, type: 'child' },
    { person1Index: 10, person2Index: 9, type: 'child' },
    // Aleksandar + Draga
    { person1Index: 10, person2Index: 11, type: 'spouse' }
  ]
}

// ============================================
// KARAĐORĐEVIĆ DYNASTY (1804-1945)
// ============================================
const karadjordjevicFamily: FamilyData = {
  name: 'Karađorđević',
  birthPlace: 'Viševac',
  description: 'Srpska i jugoslovenska vladarska dinastija. Osnivač je Karađorđe Petrović, vođa Prvog srpskog ustanka.',
  persons: [
    // Generation 0 - Founder
    {
      firstName: 'Đorđe',
      lastName: 'Petrović',
      nickname: 'Karađorđe',
      gender: 'male',
      birthDate: '1768-11-14',
      deathDate: '1817-07-25',
      birthPlace: 'Viševac',
      bio: 'Vožd Prvog srpskog ustanka (1804-1813). Osnivač dinastije Karađorđević. Ubijen po nalogu Miloša Obrenovića.'
    },
    {
      firstName: 'Jelena',
      lastName: 'Jovanović',
      gender: 'female',
      birthDate: '1770-01-01',
      deathDate: '1842-01-01',
      birthPlace: 'Srbija',
      bio: 'Supruga Karađorđa.'
    },
    // Generation 1
    {
      firstName: 'Aleksandar',
      lastName: 'Karađorđević',
      gender: 'male',
      birthDate: '1806-10-11',
      deathDate: '1885-05-03',
      birthPlace: 'Topola',
      bio: 'Sin Karađorđa. Knez Srbije (1842-1858).'
    },
    {
      firstName: 'Persida',
      lastName: 'Nenadović',
      gender: 'female',
      birthDate: '1813-01-01',
      deathDate: '1873-01-01',
      birthPlace: 'Srbija',
      bio: 'Supruga kneza Aleksandra Karađorđevića.'
    },
    // Generation 2
    {
      firstName: 'Petar',
      lastName: 'Karađorđević',
      nickname: 'I',
      gender: 'male',
      birthDate: '1844-07-11',
      deathDate: '1921-08-16',
      birthPlace: 'Beograd',
      bio: 'Unuk Karađorđa. Kralj Srbije (1903-1918), zatim kralj Srba, Hrvata i Slovenaca (1918-1921). Oslobodilac.'
    },
    {
      firstName: 'Zorka',
      lastName: 'Petrović-Njegoš',
      gender: 'female',
      birthDate: '1864-12-23',
      deathDate: '1890-03-16',
      birthPlace: 'Cetinje',
      bio: 'Crnogorska princeza, supruga kralja Petra I. Ćerka crnogorskog kralja Nikole I.'
    },
    // Generation 3 - Children of Petar I
    {
      firstName: 'Đorđe',
      lastName: 'Karađorđević',
      gender: 'male',
      birthDate: '1887-08-27',
      deathDate: '1972-10-17',
      birthPlace: 'Cetinje',
      bio: 'Najstariji sin kralja Petra I. Odrekao se prava na presto 1909. godine.'
    },
    {
      firstName: 'Aleksandar',
      lastName: 'Karađorđević',
      nickname: 'Ujedinitelj',
      gender: 'male',
      birthDate: '1888-12-16',
      deathDate: '1934-10-09',
      birthPlace: 'Cetinje',
      bio: 'Regent Srbije (1914-1921), kralj Srba, Hrvata i Slovenaca (1921-1929), kralj Jugoslavije (1929-1934). Ubijen u atentatu u Marseju.'
    },
    {
      firstName: 'Marija',
      lastName: 'Karađorđević',
      gender: 'female',
      birthDate: '1900-01-06',
      deathDate: '1961-06-22',
      birthPlace: 'Gotha',
      bio: 'Rumunska princeza, supruga kralja Aleksandra I. Kraljica Jugoslavije.'
    },
    // Generation 4
    {
      firstName: 'Petar',
      lastName: 'Karađorđević',
      nickname: 'II',
      gender: 'male',
      birthDate: '1923-09-06',
      deathDate: '1970-11-03',
      birthPlace: 'Beograd',
      bio: 'Poslednji kralj Jugoslavije (1934-1945). Živeo u egzilu nakon Drugog svetskog rata.'
    },
    {
      firstName: 'Aleksandra',
      lastName: 'Karađorđević',
      gender: 'female',
      birthDate: '1921-03-25',
      deathDate: '1993-01-30',
      birthPlace: 'Atina',
      bio: 'Grčka princeza, supruga kralja Petra II. Poslednja kraljica Jugoslavije.'
    },
    {
      firstName: 'Tomislav',
      lastName: 'Karađorđević',
      gender: 'male',
      birthDate: '1928-01-19',
      deathDate: '2000-07-12',
      birthPlace: 'Beograd',
      bio: 'Drugi sin kralja Aleksandra I. Jugoslovenski princ.'
    },
    {
      firstName: 'Andrej',
      lastName: 'Karađorđević',
      gender: 'male',
      birthDate: '1929-06-28',
      deathDate: '1990-04-07',
      birthPlace: 'Bled',
      bio: 'Treći sin kralja Aleksandra I. Jugoslovenski princ.'
    },
    // Generation 5 - Current pretender
    {
      firstName: 'Aleksandar',
      lastName: 'Karađorđević',
      nickname: 'II',
      gender: 'male',
      birthDate: '1945-07-17',
      birthPlace: 'London',
      bio: 'Sin kralja Petra II. Prestolonasled Jugoslavije. Živi u Beogradu od 2001.'
    }
  ],
  relationships: [
    // Karađorđe + Jelena
    { person1Index: 0, person2Index: 1, type: 'spouse' },
    // Aleksandar
    { person1Index: 2, person2Index: 0, type: 'child' },
    { person1Index: 2, person2Index: 1, type: 'child' },
    // Aleksandar + Persida
    { person1Index: 2, person2Index: 3, type: 'spouse' },
    // Petar I
    { person1Index: 4, person2Index: 2, type: 'child' },
    { person1Index: 4, person2Index: 3, type: 'child' },
    // Petar I + Zorka
    { person1Index: 4, person2Index: 5, type: 'spouse' },
    // Children of Petar I
    { person1Index: 6, person2Index: 4, type: 'child' }, // Đorđe
    { person1Index: 6, person2Index: 5, type: 'child' },
    { person1Index: 7, person2Index: 4, type: 'child' }, // Aleksandar Ujedinitelj
    { person1Index: 7, person2Index: 5, type: 'child' },
    // Aleksandar + Marija
    { person1Index: 7, person2Index: 8, type: 'spouse' },
    // Children of Aleksandar I
    { person1Index: 9, person2Index: 7, type: 'child' },  // Petar II
    { person1Index: 9, person2Index: 8, type: 'child' },
    { person1Index: 11, person2Index: 7, type: 'child' }, // Tomislav
    { person1Index: 11, person2Index: 8, type: 'child' },
    { person1Index: 12, person2Index: 7, type: 'child' }, // Andrej
    { person1Index: 12, person2Index: 8, type: 'child' },
    // Petar II + Aleksandra
    { person1Index: 9, person2Index: 10, type: 'spouse' },
    // Aleksandar II
    { person1Index: 13, person2Index: 9, type: 'child' },
    { person1Index: 13, person2Index: 10, type: 'child' }
  ]
}

// ============================================
// SEED FUNCTION
// ============================================
async function seedFamily(familyData: FamilyData): Promise<{ familyId: number; personIds: number[] }> {
  // Create family
  const family = await familyRepository.getOrCreate(familyData.name, familyData.birthPlace)
  const familyId = family.id!

  // Update family description if provided
  if (familyData.description) {
    await db.families.update(familyId, { description: familyData.description })
  }

  // Create persons
  const personIds: number[] = []
  for (const personData of familyData.persons) {
    const personId = await personRepository.create({
      ...personData,
      bio: personData.bio || '',
      familyId,
      anecdotes: []
    })
    personIds.push(personId)
  }

  // Set first person as founder
  await db.families.update(familyId, { founderId: personIds[0] })

  // Create relationships
  for (const rel of familyData.relationships) {
    const person1Id = personIds[rel.person1Index]
    const person2Id = personIds[rel.person2Index]
    await relationshipRepository.create(person1Id, person2Id, rel.type)
  }

  return { familyId, personIds }
}

export async function seedHistoricalFamilies(): Promise<{
  nemanjic: { familyId: number; personIds: number[] }
  obrenovic: { familyId: number; personIds: number[] }
  karadjordjevic: { familyId: number; personIds: number[] }
}> {
  console.log('Seeding historical Serbian families...')

  const nemanjic = await seedFamily(nemanjicFamily)
  console.log(`✓ Nemanjić dynasty: ${nemanjic.personIds.length} persons`)

  const obrenovic = await seedFamily(obrenovicFamily)
  console.log(`✓ Obrenović dynasty: ${obrenovic.personIds.length} persons`)

  const karadjordjevic = await seedFamily(karadjordjevicFamily)
  console.log(`✓ Karađorđević dynasty: ${karadjordjevic.personIds.length} persons`)

  console.log('Done! Historical families seeded successfully.')

  return { nemanjic, obrenovic, karadjordjevic }
}

/**
 * Idempotent function — checks if historical families exist and seeds only missing ones.
 * Safe to call on every app startup.
 */
export async function ensureHistoricalFamilies(): Promise<void> {
  const nemanjic = await familyRepository.getByName('nemanjić')
  const obrenovic = await familyRepository.getByName('obrenović')
  const karadjordjevic = await familyRepository.getByName('karađorđević')

  if (nemanjic && obrenovic && karadjordjevic) return

  if (!nemanjic) await seedFamily(nemanjicFamily)
  if (!obrenovic) await seedFamily(obrenovicFamily)
  if (!karadjordjevic) await seedFamily(karadjordjevicFamily)
}

// Export individual family data for reference
export { nemanjicFamily, obrenovicFamily, karadjordjevicFamily }
