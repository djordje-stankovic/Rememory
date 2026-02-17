// ---- Title Tiers ----

export interface TitleTier {
  level: number
  nameKey: string
  descKey: string
  minKolena: number
  minCompleteness: number
}

export const TITLE_TIERS: TitleTier[] = [
  { level: 1, nameKey: 'gamification.titles.klica',         descKey: 'gamification.titles.klicaDesc',         minKolena: 1,  minCompleteness: 20 },
  { level: 2, nameKey: 'gamification.titles.mladica',       descKey: 'gamification.titles.mladicaDesc',       minKolena: 2,  minCompleteness: 35 },
  { level: 3, nameKey: 'gamification.titles.grana',         descKey: 'gamification.titles.granaDesc',         minKolena: 3,  minCompleteness: 45 },
  { level: 4, nameKey: 'gamification.titles.hrast',         descKey: 'gamification.titles.hrastDesc',         minKolena: 5,  minCompleteness: 55 },
  { level: 5, nameKey: 'gamification.titles.cuvarOgnjista', descKey: 'gamification.titles.cuvarOgnjistaDes',  minKolena: 7,  minCompleteness: 65 },
  { level: 6, nameKey: 'gamification.titles.letopisac',     descKey: 'gamification.titles.letopisacDesc',     minKolena: 9,  minCompleteness: 75 },
  { level: 7, nameKey: 'gamification.titles.rodoslovac',    descKey: 'gamification.titles.rodoslovacDesc',    minKolena: 11, minCompleteness: 85 },
  { level: 8, nameKey: 'gamification.titles.beliOrao',      descKey: 'gamification.titles.beliOraoDesc',      minKolena: 14, minCompleteness: 90 },
]

// ---- Achievement Medals ----

export type AchievementId =
  | 'prvi-korak'
  | 'porodicna-slika'
  | 'pripovedac'
  | 'kartograf'
  | 'hronicar'
  | 'arhivar'
  | 'spona'
  | 'intervjuista'
  | 'kviz-majstor'
  | 'stub-porodice'
  | 'zlatna-generacija'

export interface AchievementDef {
  id: AchievementId
  nameKey: string
  descKey: string
  threshold?: number
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'prvi-korak',        nameKey: 'gamification.achievements.prviKorak',        descKey: 'gamification.achievements.prviKorakDesc' },
  { id: 'porodicna-slika',   nameKey: 'gamification.achievements.porodicnaSlika',   descKey: 'gamification.achievements.porodicnaSlikaDesc',   threshold: 10 },
  { id: 'pripovedac',        nameKey: 'gamification.achievements.pripovedac',       descKey: 'gamification.achievements.pripovedacDesc',       threshold: 5 },
  { id: 'kartograf',         nameKey: 'gamification.achievements.kartograf',        descKey: 'gamification.achievements.kartografDesc',        threshold: 10 },
  { id: 'hronicar',          nameKey: 'gamification.achievements.hronicar',         descKey: 'gamification.achievements.hronicarDesc',         threshold: 20 },
  { id: 'arhivar',           nameKey: 'gamification.achievements.arhivar',          descKey: 'gamification.achievements.arhivarDesc',          threshold: 5 },
  { id: 'spona',             nameKey: 'gamification.achievements.spona',            descKey: 'gamification.achievements.sponaDesc',            threshold: 20 },
  { id: 'intervjuista',      nameKey: 'gamification.achievements.intervjuista',     descKey: 'gamification.achievements.intervjuistaDesc',     threshold: 3 },
  { id: 'kviz-majstor',      nameKey: 'gamification.achievements.kvizMajstor',      descKey: 'gamification.achievements.kvizMajstorDesc' },
  { id: 'stub-porodice',     nameKey: 'gamification.achievements.stubPorodice',     descKey: 'gamification.achievements.stubPorodiceDesc' },
  { id: 'zlatna-generacija', nameKey: 'gamification.achievements.zlatnaGeneracija', descKey: 'gamification.achievements.zlatnaGeneracijaDesc' },
]

export interface AchievementState {
  def: AchievementDef
  unlocked: boolean
  progress?: number
  progressMax?: number
}
