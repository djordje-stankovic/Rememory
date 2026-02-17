/**
 * Historical Events Service for "Životni Okvir" (Life Frame)
 *
 * Local dataset of historical events relevant to Serbia/Yugoslavia/Balkans.
 * Used to auto-generate historical context for a person based on their
 * birth year, death year, and birthplace.
 */

export interface HistoricalEvent {
  yearStart: number
  yearEnd?: number
  titleKey: string
  descKey: string
  category: 'war' | 'political' | 'cultural' | 'economic' | 'disaster' | 'social'
  region?: 'serbia' | 'yugoslavia' | 'balkans' | 'europe' | 'world'
  icon: string
}

// Category icons
export const categoryIcons: Record<HistoricalEvent['category'], string> = {
  war: '\u{2694}\uFE0F',       // crossed swords
  political: '\u{1F3DB}\uFE0F', // classical building
  cultural: '\u{1F3AD}',        // performing arts
  economic: '\u{1F4B0}',        // money bag
  disaster: '\u{26A0}\uFE0F',   // warning
  social: '\u{1F465}',          // people
}

// Category colors for timeline
export const categoryColors: Record<HistoricalEvent['category'], string> = {
  war: '#dc2626',        // red
  political: '#2563eb',  // blue
  cultural: '#16a34a',   // green
  economic: '#ea580c',   // orange
  disaster: '#6b7280',   // gray
  social: '#9333ea',     // purple
}

/**
 * Historical events dataset (~1780-2025)
 * Focused on Serbia, Yugoslavia, and Balkans region
 */
const HISTORICAL_EVENTS: HistoricalEvent[] = [
  // Late 18th century
  {
    yearStart: 1789,
    titleKey: 'lifeFrame.events.frenchRevolution',
    descKey: 'lifeFrame.events.frenchRevolutionDesc',
    category: 'political',
    region: 'europe',
    icon: '\u{1F3DB}\uFE0F',
  },

  // Serbian Uprisings & Early 19th Century
  {
    yearStart: 1804,
    yearEnd: 1813,
    titleKey: 'lifeFrame.events.firstUprising',
    descKey: 'lifeFrame.events.firstUprisingDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1815,
    titleKey: 'lifeFrame.events.secondUprising',
    descKey: 'lifeFrame.events.secondUprisingDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1817,
    titleKey: 'lifeFrame.events.principalitySerbia',
    descKey: 'lifeFrame.events.principalitySerbiaDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1830,
    titleKey: 'lifeFrame.events.serbianAutonomy',
    descKey: 'lifeFrame.events.serbianAutonomyDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1835,
    titleKey: 'lifeFrame.events.sretenjskiUstav',
    descKey: 'lifeFrame.events.sretenjskiUstavDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },

  // Mid 19th Century
  {
    yearStart: 1848,
    titleKey: 'lifeFrame.events.revolutionsOf1848',
    descKey: 'lifeFrame.events.revolutionsOf1848Desc',
    category: 'political',
    region: 'europe',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1862,
    titleKey: 'lifeFrame.events.bombardmentBelgrade',
    descKey: 'lifeFrame.events.bombardmentBelgradeDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1867,
    titleKey: 'lifeFrame.events.turkishGarrisonsLeave',
    descKey: 'lifeFrame.events.turkishGarrisonsLeaveDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1876,
    yearEnd: 1878,
    titleKey: 'lifeFrame.events.serboTurkishWars',
    descKey: 'lifeFrame.events.serboTurkishWarsDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1878,
    titleKey: 'lifeFrame.events.berlinCongress',
    descKey: 'lifeFrame.events.berlinCongressDesc',
    category: 'political',
    region: 'balkans',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1882,
    titleKey: 'lifeFrame.events.kingdomOfSerbia',
    descKey: 'lifeFrame.events.kingdomOfSerbiaDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },

  // Late 19th Century
  {
    yearStart: 1885,
    titleKey: 'lifeFrame.events.serboBulgarianWar',
    descKey: 'lifeFrame.events.serboBulgarianWarDesc',
    category: 'war',
    region: 'balkans',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1889,
    titleKey: 'lifeFrame.events.constitution1889',
    descKey: 'lifeFrame.events.constitution1889Desc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1903,
    titleKey: 'lifeFrame.events.mayOverthrow',
    descKey: 'lifeFrame.events.mayOverthrowDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },

  // Early 20th Century
  {
    yearStart: 1906,
    yearEnd: 1911,
    titleKey: 'lifeFrame.events.pigWar',
    descKey: 'lifeFrame.events.pigWarDesc',
    category: 'economic',
    region: 'serbia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1908,
    titleKey: 'lifeFrame.events.annexationBosnia',
    descKey: 'lifeFrame.events.annexationBosniaDesc',
    category: 'political',
    region: 'balkans',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1912,
    yearEnd: 1913,
    titleKey: 'lifeFrame.events.balkanWars',
    descKey: 'lifeFrame.events.balkanWarsDesc',
    category: 'war',
    region: 'balkans',
    icon: '\u{2694}\uFE0F',
  },

  // World War I
  {
    yearStart: 1914,
    titleKey: 'lifeFrame.events.sarajevoAssassination',
    descKey: 'lifeFrame.events.sarajevoAssassinationDesc',
    category: 'war',
    region: 'balkans',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1914,
    yearEnd: 1918,
    titleKey: 'lifeFrame.events.wwi',
    descKey: 'lifeFrame.events.wwiDesc',
    category: 'war',
    region: 'europe',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1915,
    titleKey: 'lifeFrame.events.albanianRetreat',
    descKey: 'lifeFrame.events.albanianRetreatDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1918,
    titleKey: 'lifeFrame.events.salonikiBreakthrough',
    descKey: 'lifeFrame.events.salonikiBreakthroughDesc',
    category: 'war',
    region: 'balkans',
    icon: '\u{2694}\uFE0F',
  },

  // Kingdom of Yugoslavia
  {
    yearStart: 1918,
    titleKey: 'lifeFrame.events.kingdomSHS',
    descKey: 'lifeFrame.events.kingdomSHSDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1921,
    titleKey: 'lifeFrame.events.vidovdanConstitution',
    descKey: 'lifeFrame.events.vidovdanConstitutionDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1929,
    titleKey: 'lifeFrame.events.sixthJanDictatorship',
    descKey: 'lifeFrame.events.sixthJanDictatorshipDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1929,
    yearEnd: 1933,
    titleKey: 'lifeFrame.events.greatDepression',
    descKey: 'lifeFrame.events.greatDepressionDesc',
    category: 'economic',
    region: 'world',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1934,
    titleKey: 'lifeFrame.events.assassinationAlexander',
    descKey: 'lifeFrame.events.assassinationAlexanderDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },

  // World War II
  {
    yearStart: 1939,
    yearEnd: 1945,
    titleKey: 'lifeFrame.events.wwii',
    descKey: 'lifeFrame.events.wwiiDesc',
    category: 'war',
    region: 'world',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1941,
    titleKey: 'lifeFrame.events.aprilWar',
    descKey: 'lifeFrame.events.aprilWarDesc',
    category: 'war',
    region: 'yugoslavia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1941,
    yearEnd: 1945,
    titleKey: 'lifeFrame.events.naziOccupation',
    descKey: 'lifeFrame.events.naziOccupationDesc',
    category: 'war',
    region: 'yugoslavia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1941,
    yearEnd: 1945,
    titleKey: 'lifeFrame.events.partisanResistance',
    descKey: 'lifeFrame.events.partisanResistanceDesc',
    category: 'war',
    region: 'yugoslavia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1942,
    titleKey: 'lifeFrame.events.avnoj',
    descKey: 'lifeFrame.events.avnojDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1944,
    titleKey: 'lifeFrame.events.belgradeLiberations',
    descKey: 'lifeFrame.events.belgradeLiberationsDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },

  // Socialist Yugoslavia
  {
    yearStart: 1945,
    titleKey: 'lifeFrame.events.sfryFounded',
    descKey: 'lifeFrame.events.sfryFoundedDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1946,
    titleKey: 'lifeFrame.events.agrarianReform',
    descKey: 'lifeFrame.events.agrarianReformDesc',
    category: 'economic',
    region: 'yugoslavia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1948,
    titleKey: 'lifeFrame.events.titorStalinSplit',
    descKey: 'lifeFrame.events.titorStalinSplitDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1948,
    yearEnd: 1956,
    titleKey: 'lifeFrame.events.goliOtok',
    descKey: 'lifeFrame.events.goliOtokDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1950,
    titleKey: 'lifeFrame.events.selfManagement',
    descKey: 'lifeFrame.events.selfManagementDesc',
    category: 'economic',
    region: 'yugoslavia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1953,
    titleKey: 'lifeFrame.events.newConstitution1953',
    descKey: 'lifeFrame.events.newConstitution1953Desc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1955,
    titleKey: 'lifeFrame.events.nonAlignedOrigins',
    descKey: 'lifeFrame.events.nonAlignedOriginsDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1961,
    titleKey: 'lifeFrame.events.nonAlignedMovement',
    descKey: 'lifeFrame.events.nonAlignedMovementDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1963,
    titleKey: 'lifeFrame.events.skopjeEarthquake',
    descKey: 'lifeFrame.events.skopjeEarthquakeDesc',
    category: 'disaster',
    region: 'yugoslavia',
    icon: '\u{26A0}\uFE0F',
  },
  {
    yearStart: 1965,
    titleKey: 'lifeFrame.events.economicReform1965',
    descKey: 'lifeFrame.events.economicReform1965Desc',
    category: 'economic',
    region: 'yugoslavia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1968,
    titleKey: 'lifeFrame.events.studentProtests1968',
    descKey: 'lifeFrame.events.studentProtests1968Desc',
    category: 'social',
    region: 'yugoslavia',
    icon: '\u{1F465}',
  },
  {
    yearStart: 1969,
    titleKey: 'lifeFrame.events.moonLanding',
    descKey: 'lifeFrame.events.moonLandingDesc',
    category: 'cultural',
    region: 'world',
    icon: '\u{1F3AD}',
  },
  {
    yearStart: 1971,
    titleKey: 'lifeFrame.events.croatianSpring',
    descKey: 'lifeFrame.events.croatianSpringDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1974,
    titleKey: 'lifeFrame.events.constitution1974',
    descKey: 'lifeFrame.events.constitution1974Desc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1976,
    titleKey: 'lifeFrame.events.barRailway',
    descKey: 'lifeFrame.events.barRailwayDesc',
    category: 'economic',
    region: 'yugoslavia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1978,
    titleKey: 'lifeFrame.events.yugoCarExport',
    descKey: 'lifeFrame.events.yugoCarExportDesc',
    category: 'economic',
    region: 'yugoslavia',
    icon: '\u{1F4B0}',
  },

  // 1980s
  {
    yearStart: 1980,
    titleKey: 'lifeFrame.events.titoDeath',
    descKey: 'lifeFrame.events.titoDeathDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1980,
    titleKey: 'lifeFrame.events.titoFuneral',
    descKey: 'lifeFrame.events.titoFuneralDesc',
    category: 'social',
    region: 'yugoslavia',
    icon: '\u{1F465}',
  },
  {
    yearStart: 1981,
    titleKey: 'lifeFrame.events.kosovoProtests1981',
    descKey: 'lifeFrame.events.kosovoProtests1981Desc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1984,
    titleKey: 'lifeFrame.events.sarajevoOlympics',
    descKey: 'lifeFrame.events.sarajevoOlympicsDesc',
    category: 'cultural',
    region: 'yugoslavia',
    icon: '\u{1F3AD}',
  },
  {
    yearStart: 1986,
    titleKey: 'lifeFrame.events.sanuMemorandum',
    descKey: 'lifeFrame.events.sanuMemorandumDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1987,
    titleKey: 'lifeFrame.events.milosevicRise',
    descKey: 'lifeFrame.events.milosevicRiseDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1988,
    yearEnd: 1989,
    titleKey: 'lifeFrame.events.antiburokratskaRev',
    descKey: 'lifeFrame.events.antiburokratskaRevDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1989,
    titleKey: 'lifeFrame.events.gazimestanSpeech',
    descKey: 'lifeFrame.events.gazimestanSpeechDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1989,
    titleKey: 'lifeFrame.events.berlinWallFall',
    descKey: 'lifeFrame.events.berlinWallFallDesc',
    category: 'political',
    region: 'europe',
    icon: '\u{1F3DB}\uFE0F',
  },

  // Yugoslav Wars & 1990s
  {
    yearStart: 1990,
    titleKey: 'lifeFrame.events.multipartyElections',
    descKey: 'lifeFrame.events.multipartyElectionsDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1991,
    yearEnd: 1995,
    titleKey: 'lifeFrame.events.yugoslavWars',
    descKey: 'lifeFrame.events.yugoslavWarsDesc',
    category: 'war',
    region: 'yugoslavia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1991,
    titleKey: 'lifeFrame.events.slovenianIndependence',
    descKey: 'lifeFrame.events.slovenianIndependenceDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1992,
    titleKey: 'lifeFrame.events.fryFormed',
    descKey: 'lifeFrame.events.fryFormedDesc',
    category: 'political',
    region: 'yugoslavia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1992,
    yearEnd: 1995,
    titleKey: 'lifeFrame.events.bosnianWar',
    descKey: 'lifeFrame.events.bosnianWarDesc',
    category: 'war',
    region: 'balkans',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1992,
    yearEnd: 2000,
    titleKey: 'lifeFrame.events.unSanctions',
    descKey: 'lifeFrame.events.unSanctionsDesc',
    category: 'economic',
    region: 'serbia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1993,
    titleKey: 'lifeFrame.events.hyperinflation',
    descKey: 'lifeFrame.events.hyperinflationDesc',
    category: 'economic',
    region: 'serbia',
    icon: '\u{1F4B0}',
  },
  {
    yearStart: 1995,
    titleKey: 'lifeFrame.events.daytonAccords',
    descKey: 'lifeFrame.events.daytonAccordsDesc',
    category: 'political',
    region: 'balkans',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 1996,
    yearEnd: 1997,
    titleKey: 'lifeFrame.events.protests1996',
    descKey: 'lifeFrame.events.protests1996Desc',
    category: 'social',
    region: 'serbia',
    icon: '\u{1F465}',
  },
  {
    yearStart: 1998,
    yearEnd: 1999,
    titleKey: 'lifeFrame.events.kosovoWar',
    descKey: 'lifeFrame.events.kosovoWarDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 1999,
    titleKey: 'lifeFrame.events.natoBombing',
    descKey: 'lifeFrame.events.natoBombingDesc',
    category: 'war',
    region: 'serbia',
    icon: '\u{2694}\uFE0F',
  },

  // 2000s
  {
    yearStart: 2000,
    titleKey: 'lifeFrame.events.octoberOverthrow',
    descKey: 'lifeFrame.events.octoberOverthrowDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2001,
    titleKey: 'lifeFrame.events.milosevicArrested',
    descKey: 'lifeFrame.events.milosevicArrestedDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2003,
    titleKey: 'lifeFrame.events.djindjicAssassination',
    descKey: 'lifeFrame.events.djindjicAssassinationDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2003,
    titleKey: 'lifeFrame.events.stateUnionSCG',
    descKey: 'lifeFrame.events.stateUnionSCGDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2006,
    titleKey: 'lifeFrame.events.montenegroIndependence',
    descKey: 'lifeFrame.events.montenegroIndependenceDesc',
    category: 'political',
    region: 'balkans',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2006,
    titleKey: 'lifeFrame.events.serbiaIndependence',
    descKey: 'lifeFrame.events.serbiaIndependenceDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2008,
    titleKey: 'lifeFrame.events.kosovoDeclaration',
    descKey: 'lifeFrame.events.kosovoDeclarationDesc',
    category: 'political',
    region: 'balkans',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2008,
    titleKey: 'lifeFrame.events.globalFinancialCrisis',
    descKey: 'lifeFrame.events.globalFinancialCrisisDesc',
    category: 'economic',
    region: 'world',
    icon: '\u{1F4B0}',
  },

  // 2010s
  {
    yearStart: 2012,
    titleKey: 'lifeFrame.events.euCandidacy',
    descKey: 'lifeFrame.events.euCandidacyDesc',
    category: 'political',
    region: 'serbia',
    icon: '\u{1F3DB}\uFE0F',
  },
  {
    yearStart: 2014,
    titleKey: 'lifeFrame.events.floods2014',
    descKey: 'lifeFrame.events.floods2014Desc',
    category: 'disaster',
    region: 'serbia',
    icon: '\u{26A0}\uFE0F',
  },
  {
    yearStart: 2015,
    titleKey: 'lifeFrame.events.migrantCrisis',
    descKey: 'lifeFrame.events.migrantCrisisDesc',
    category: 'social',
    region: 'balkans',
    icon: '\u{1F465}',
  },

  // 2020s
  {
    yearStart: 2020,
    yearEnd: 2022,
    titleKey: 'lifeFrame.events.covidPandemic',
    descKey: 'lifeFrame.events.covidPandemicDesc',
    category: 'disaster',
    region: 'world',
    icon: '\u{26A0}\uFE0F',
  },
  {
    yearStart: 2022,
    titleKey: 'lifeFrame.events.ukraineWar',
    descKey: 'lifeFrame.events.ukraineWarDesc',
    category: 'war',
    region: 'europe',
    icon: '\u{2694}\uFE0F',
  },
  {
    yearStart: 2023,
    titleKey: 'lifeFrame.events.massShootings2023',
    descKey: 'lifeFrame.events.massShootings2023Desc',
    category: 'disaster',
    region: 'serbia',
    icon: '\u{26A0}\uFE0F',
  },
  {
    yearStart: 2024,
    titleKey: 'lifeFrame.events.protests2024',
    descKey: 'lifeFrame.events.protests2024Desc',
    category: 'social',
    region: 'serbia',
    icon: '\u{1F465}',
  },
]

/**
 * Get historical events that overlap with a person's lifetime.
 *
 * @param birthYear - Person's birth year
 * @param deathYear - Person's death year (null if alive)
 * @param birthPlace - Optional birthplace for region filtering
 * @returns Sorted array of events during person's lifetime
 */
export function getLifeFrameEvents(
  birthYear: number,
  deathYear: number | null,
  _birthPlace?: string,
): HistoricalEvent[] {
  const endYear = deathYear ?? new Date().getFullYear()

  return HISTORICAL_EVENTS
    .filter(event => {
      const eventEnd = event.yearEnd ?? event.yearStart
      // Event overlaps with lifetime: event starts before person dies AND event ends after person is born
      return event.yearStart <= endYear && eventEnd >= birthYear
    })
    .sort((a, b) => a.yearStart - b.yearStart)
}

/**
 * Get all category labels for i18n
 */
export function getCategoryKey(category: HistoricalEvent['category']): string {
  return `lifeFrame.category.${category}`
}
