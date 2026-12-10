/** Season metadata types + pure helpers — safe in server and client components. */
export type Gender = 'M' | 'F'

/** public_genders: live for that gender, or past preseason. live_genders: is_public_default for that gender. */
export type SeasonInfo = {
  id: number
  label: string
  start_year: number
  end_year: number
  public_genders: Gender[]
  live_genders: Gender[]
  /** season_gender_state.stage per gender; missing = season doesn't exist for that gender. */
  stages: Partial<Record<Gender, string>>
}

/** Season id for a YYYY-MM-DD date. Seasons are keyed by championship (ending)
 *  year and run summer to spring, so July onward belongs to next year's season. */
export function seasonIdForDate(isoDate: string): number {
  const [y, m] = isoDate.split('-').map(Number)
  return m >= 7 ? y + 1 : y
}

export function seasonLabel(seasons: SeasonInfo[], id: number): string | undefined {
  return seasons.find(s => s.id === id)?.label
}

/** Newest first. Season IDs are not chronological once past seasons are backfilled. */
export function sortSeasonIds(seasons: SeasonInfo[], ids: number[]): number[] {
  const year = new Map(seasons.map(s => [s.id, s.start_year]))
  return [...ids].sort((a, b) => (year.get(b) ?? b) - (year.get(a) ?? a))
}

/** Live season for a gender; falls back to its newest public season, then newest season. */
export function liveSeasonId(seasons: SeasonInfo[], gender: Gender): number | undefined {
  return (
    seasons.find(s => s.live_genders.includes(gender)) ??
    seasons.find(s => s.public_genders.includes(gender)) ??
    seasons[0]
  )?.id
}

/** The season an admin import starts on (Kyle 2026-12-08: girls Dec 7 duals landed in archived 2025-26 because the
 *  import picked the public season while girls 2026-27 was still preseason): the season in progress for that side
 *  (workingSeason), or a remembered pick if that season isn't archived for the side. */
export function importSeasonId(seasons: SeasonInfo[], gender: Gender, remembered?: number | null): number {
  const keep = remembered != null && seasons.find(s => s.id === remembered)
  if (keep && keep.stages[gender] && keep.stages[gender] !== 'archived') return keep.id
  return workingSeason(seasons, gender)?.id ?? seasons[0]?.id ?? 0
}

/** Request header src/proxy.ts sets from the address's ?season= (src/lib/get-season.ts reads it) */
export const SEASON_HEADER = 'x-mw-season'

/** Season in progress for a gender: its newest season (by start_year). Backfilled past seasons are older, so never chosen. */
export function workingSeason(seasons: SeasonInfo[], gender: Gender): SeasonInfo | undefined {
  return seasons.filter(s => s.stages[gender]).sort((a, b) => b.start_year - a.start_year)[0]
}

/** The season immediately before this one chronologically. */
export function previousSeason(seasons: SeasonInfo[], season: SeasonInfo): SeasonInfo | undefined {
  return seasons.filter(s => s.start_year < season.start_year).sort((a, b) => b.start_year - a.start_year)[0]
}

/** Labels newest-first ("2026-27", "2025-26", …) from the newest season back to the season starting in
 *  oldestStartYear — for pickers that reach further back than the seasons table (MS, offseason history). */
export function seasonLabelsBackTo(seasons: SeasonInfo[], oldestStartYear: number): string[] {
  const newest = Math.max(oldestStartYear, ...seasons.map(s => s.start_year))
  const labels: string[] = []
  for (let y = newest; y >= oldestStartYear; y--) labels.push(`${y}-${String(y + 1).slice(-2)}`)
  return labels
}
