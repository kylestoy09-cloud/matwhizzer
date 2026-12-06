// What counts as a medal (Kyle 2026-12-06: "remove all 4th place district medals. they aren't medals. set that rule
// up"). A district medal is 1st, 2nd or 3rd; region and State finishes count as before. 4th at a district is still a
// placement (results, brackets, the rating keep it); it is never shown or counted as a medal. Every place that turns
// finishes into medals goes through isMedal: the wrestler profile's medal counts and Medal Bin, the History tabs'
// Podium by School, the high school medal chips on college pages.
export type MedalLevel = 'district' | 'region' | 'state'
export const DISTRICT_MEDAL_PLACES = 3

export function isMedal(level: MedalLevel, place: number | null | undefined): boolean {
  if (place == null || place < 1) return false
  return level === 'district' ? place <= DISTRICT_MEDAL_PLACES : true
}

/** a tournament_type → its medal level ('districts' / 'girls_districts' → district, ...); null = not a postseason level */
export function medalLevelOf(tournamentType: string | null | undefined): MedalLevel | null {
  const t = tournamentType ?? ''
  if (/district/i.test(t)) return 'district'
  if (/region/i.test(t)) return 'region'
  if (/state/i.test(t)) return 'state'
  return null
}
